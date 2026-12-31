"""
Simulation Engine Orchestrator.

Owns all simulation state, thread lifecycles, epoch fencing (so stale threads
from a previous simulation can never affect a reset simulation), auto-traffic
generation thread, and state snapshots.
"""

from __future__ import annotations

import random
import threading
import time
from collections import deque
from typing import Deque, Dict, List, Optional

from .car import CAR_COLORS, CarRecord, CarWorker
from .config import DEFAULT_CONFIG
from .models import (
    DIRECTIONS_ORDER,
    CarSnapshot,
    CarState,
    Direction,
    EventType,
    SchedulerSnapshot,
    SimulationEvent,
    SimulationStateSnapshot,
    SimulationStatus,
    ThreadSummary,
)
from .queue_manager import QueueManager
from .statistics_manager import StatisticsManager
from .synchronization import SynchronizationManager
from .traffic_controller import TrafficController
from .websocket_manager import WebSocketManager


class SimulationEngine:
    """Central thread-safe simulation coordinator."""

    def __init__(self, ws_manager: Optional[WebSocketManager] = None) -> None:
        self.ws_manager = ws_manager or WebSocketManager()
        self.queue_manager = QueueManager()
        self.sync_manager = SynchronizationManager()
        self.stats_manager = StatisticsManager()

        self._control_lock = threading.Lock()
        self._registry_lock = threading.Lock()
        self._id_lock = threading.Lock()
        self._seq_lock = threading.Lock()

        self._epoch: int = 1
        self._status: SimulationStatus = SimulationStatus.IDLE
        self._auto_traffic: bool = False
        self._auto_interval_ms: int = DEFAULT_CONFIG.default_auto_interval_ms
        self._simulation_speed: float = DEFAULT_CONFIG.default_speed

        self._car_counter: int = 0
        self._event_seq: int = 0

        self._running_event = threading.Event()
        self._cancel_event = threading.Event()
        self._crossing_done_event = threading.Event()

        self._cars: Dict[str, CarRecord] = {}
        self._workers: Dict[str, CarWorker] = {}
        self._all_worker_threads: List[CarWorker] = []
        self._recent_completed: Deque[CarRecord] = deque(maxlen=25)

        self._controller: Optional[TrafficController] = None
        self._auto_thread: Optional[threading.Thread] = None
        self._auto_stop_event = threading.Event()

    # ------------------------------------------------------------------
    # Event Publishing (Epoch-Fenced)
    # ------------------------------------------------------------------
    def _next_seq(self) -> int:
        with self._seq_lock:
            self._event_seq += 1
            return self._event_seq

    def emit(
        self,
        event_type: EventType,
        message: str,
        car_id: Optional[str] = None,
        direction: Optional[Direction] = None,
        data: Optional[Dict[str, object]] = None,
        epoch: Optional[int] = None,
    ) -> None:
        """
        Publish an event to the Producer-Consumer queue if it belongs to the
        current simulation epoch. Stale threads from an old epoch are ignored.
        """
        current_epoch = self._epoch
        if epoch is not None and epoch != current_epoch:
            return
        event = SimulationEvent(
            seq=self._next_seq(),
            epoch=current_epoch,
            type=event_type,
            car_id=car_id,
            direction=direction,
            message=message,
            data=data or {},
        )
        self.ws_manager.publish_event(event)

    # ------------------------------------------------------------------
    # Lifecycle Controls: Start, Pause, Resume, Reset, Shutdown
    # ------------------------------------------------------------------
    def start(self) -> SimulationStateSnapshot:
        with self._control_lock:
            return self._start_unlocked()

    def _start_unlocked(self) -> SimulationStateSnapshot:
        if self._status == SimulationStatus.RUNNING:
            return self.get_state_snapshot()

        if self._status == SimulationStatus.PAUSED:
            return self._resume_unlocked()

        self._cancel_event.clear()
        self._running_event.set()
        self._status = SimulationStatus.RUNNING
        self.stats_manager.on_simulation_started()

        if self._controller is None or not self._controller.is_alive():
            self._controller = TrafficController(
                epoch=self._epoch,
                queue_manager=self.queue_manager,
                running_event=self._running_event,
                cancel_event=self._cancel_event,
                crossing_done_event=self._crossing_done_event,
                get_worker=self._get_worker,
                get_speed=self.get_speed,
                emit=self.emit,
                on_after_serve=self._broadcast_stats_update,
            )
            self._controller.start()

        if self._auto_traffic:
            self._ensure_auto_thread_started()

        self.emit(
            EventType.SIMULATION_RESUMED,
            message="Simulation started. TrafficController thread active.",
            data={"status": self._status.value},
        )
        self._broadcast_stats_update()
        return self.get_state_snapshot()

    def pause(self) -> SimulationStateSnapshot:
        with self._control_lock:
            if self._status != SimulationStatus.RUNNING:
                return self.get_state_snapshot()

            self._running_event.clear()
            self._status = SimulationStatus.PAUSED
            self.stats_manager.on_simulation_paused()

            self.emit(
                EventType.SIMULATION_PAUSED,
                message="Simulation paused safely. Waiting threads remain blocked without holding mutex.",
                data={"status": self._status.value},
            )
            self._broadcast_stats_update()
            return self.get_state_snapshot()

    def resume(self) -> SimulationStateSnapshot:
        with self._control_lock:
            if self._status == SimulationStatus.IDLE:
                return self._start_unlocked()
            if self._status != SimulationStatus.PAUSED:
                return self.get_state_snapshot()
            return self._resume_unlocked()

    def _resume_unlocked(self) -> SimulationStateSnapshot:
        self._running_event.set()
        self._status = SimulationStatus.RUNNING
        self.stats_manager.on_simulation_started()

        if self._auto_traffic:
            self._ensure_auto_thread_started()

        self.emit(
            EventType.SIMULATION_RESUMED,
            message="Simulation resumed.",
            data={"status": self._status.value},
        )
        self._broadcast_stats_update()
        return self.get_state_snapshot()

    def reset(self) -> SimulationStateSnapshot:
        """
        Safely stop all running threads from the current epoch, join them so no
        stale worker can interfere, and reset all state cleanly.
        """
        with self._control_lock:
            self._teardown_threads_unlocked()

            # Advance epoch & reset state for the fresh simulation.
            self._epoch += 1
            self._status = SimulationStatus.IDLE
            self._auto_traffic = False
            self._cancel_event.clear()
            self._running_event.clear()
            self._crossing_done_event.clear()

            with self._id_lock:
                self._car_counter = 0

            with self._registry_lock:
                self._cars.clear()
                self._workers.clear()
                self._all_worker_threads.clear()
                self._recent_completed.clear()

            self.queue_manager.clear_all()
            self.sync_manager.reset()
            self.stats_manager.reset()
            self._controller = None

            self.emit(
                EventType.SIMULATION_RESET,
                message="Simulation reset cleanly. All worker threads terminated and state cleared.",
                data={"snapshot": self.get_state_snapshot().model_dump(mode="json")},
                epoch=self._epoch,
            )
            self._broadcast_stats_update()
            return self.get_state_snapshot()

    def shutdown(self) -> None:
        """Cleanly terminate all threads during backend shutdown."""
        with self._control_lock:
            self._teardown_threads_unlocked()

    def _teardown_threads_unlocked(self) -> None:
        # Stop auto-traffic generator first so no new cars are created.
        self._auto_stop_event.set()
        if self._auto_thread is not None and self._auto_thread.is_alive():
            self._auto_thread.join(timeout=2.0)
        self._auto_thread = None

        # Signal cancellation and wake any waiting/paused workers + controller.
        self._cancel_event.set()
        self._running_event.set()
        self._crossing_done_event.set()

        with self._registry_lock:
            workers = list(self._all_worker_threads)

        for w in workers:
            w.wake_for_cancel()

        for w in workers:
            if w.is_alive():
                w.join(timeout=2.0)

        if self._controller is not None and self._controller.is_alive():
            self._controller.join(timeout=2.0)

    # ------------------------------------------------------------------
    # Vehicle Creation & Configuration
    # ------------------------------------------------------------------
    def add_car(
        self,
        direction: Optional[Direction] = None,
        simulate_error: bool = False,
    ) -> CarSnapshot:
        chosen_dir = direction or random.choice(DIRECTIONS_ORDER)

        with self._id_lock:
            self._car_counter += 1
            car_num = self._car_counter
            car_id = f"CAR-{car_num:04d}"

        color = CAR_COLORS[(car_num - 1) % len(CAR_COLORS)]
        record = CarRecord(
            car_id=car_id,
            direction=chosen_dir,
            color=color,
            simulate_error=simulate_error,
        )

        epoch = self._epoch
        worker = CarWorker(
            record=record,
            epoch=epoch,
            queue_manager=self.queue_manager,
            sync_manager=self.sync_manager,
            stats_manager=self.stats_manager,
            running_event=self._running_event,
            cancel_event=self._cancel_event,
            crossing_done_event=self._crossing_done_event,
            get_speed=self.get_speed,
            emit=self.emit,
            on_finished=self._on_worker_finished,
        )

        with self._registry_lock:
            self._cars[car_id] = record
            self._workers[car_id] = worker
            self._all_worker_threads.append(worker)

        self.stats_manager.record_car_arrived()
        worker.start()

        # Brief yield so the thread registers its TID and enqueues immediately for REST callers.
        deadline = time.monotonic() + 0.15
        while record.state == CarState.ARRIVED and time.monotonic() < deadline:
            time.sleep(0.005)

        self._broadcast_stats_update()
        return record.snapshot()

    def configure_auto_traffic(
        self,
        enabled: bool,
        interval_ms: Optional[int] = None,
    ) -> SimulationStateSnapshot:
        with self._control_lock:
            if interval_ms is not None:
                self._auto_interval_ms = max(300, min(10000, interval_ms))
            self._auto_traffic = enabled

            if enabled and self._status == SimulationStatus.RUNNING:
                self._ensure_auto_thread_started()
            elif not enabled:
                self._auto_stop_event.set()
                if self._auto_thread is not None and self._auto_thread.is_alive():
                    self._auto_thread.join(timeout=1.5)
                self._auto_thread = None

            self._broadcast_stats_update()
            return self.get_state_snapshot()

    def set_speed(self, speed: float) -> SimulationStateSnapshot:
        clamped = max(DEFAULT_CONFIG.min_speed, min(DEFAULT_CONFIG.max_speed, float(speed)))
        with self._control_lock:
            self._simulation_speed = round(clamped, 2)
            self._broadcast_stats_update()
            return self.get_state_snapshot()

    def get_speed(self) -> float:
        return self._simulation_speed

    def _ensure_auto_thread_started(self) -> None:
        if self._auto_thread is not None and self._auto_thread.is_alive():
            return
        self._auto_stop_event.clear()
        epoch = self._epoch
        self._auto_thread = threading.Thread(
            target=self._auto_traffic_loop,
            args=(epoch,),
            name=f"AutoTrafficGenerator-Epoch-{epoch}",
            daemon=True,
        )
        self._auto_thread.start()

    def _auto_traffic_loop(self, epoch: int) -> None:
        while not self._auto_stop_event.is_set() and not self._cancel_event.is_set():
            if self._epoch != epoch:
                return
            if not self._running_event.is_set():
                time.sleep(0.05)
                continue

            self.add_car()
            interval_s = (self._auto_interval_ms / 1000.0) / max(0.5, self._simulation_speed)
            waited = 0.0
            while waited < interval_s:
                if self._auto_stop_event.is_set() or self._cancel_event.is_set():
                    return
                step = min(0.05, interval_s - waited)
                time.sleep(step)
                waited += step

    def _get_worker(self, car_id: str) -> Optional[CarWorker]:
        with self._registry_lock:
            return self._workers.get(car_id)

    def _on_worker_finished(self, worker: CarWorker) -> None:
        with self._registry_lock:
            if worker.epoch != self._epoch:
                return
            self._workers.pop(worker.record.car_id, None)
            if worker.record.state in (CarState.COMPLETED, CarState.ERROR):
                self._recent_completed.append(worker.record)
        self._broadcast_stats_update()

    # ------------------------------------------------------------------
    # State & Statistics Snapshots
    # ------------------------------------------------------------------
    def _compute_thread_summary(self) -> ThreadSummary:
        with self._registry_lock:
            records = list(self._cars.values())
            workers = list(self._workers.values())

        active_threads = sum(1 for w in workers if w.is_alive())
        waiting = 0
        running = 0
        completed = 0
        errors = 0

        for rec in records:
            st = rec.state
            if st in (CarState.ARRIVED, CarState.WAITING):
                waiting += 1
            elif st in (CarState.AUTHORIZED, CarState.CROSSING):
                running += 1
            elif st == CarState.COMPLETED:
                completed += 1
            elif st == CarState.ERROR:
                errors += 1

        return ThreadSummary(
            active_threads=active_threads,
            waiting_threads=waiting,
            running_threads=running,
            completed_threads=completed,
            error_threads=errors,
        )

    def _broadcast_stats_update(self) -> None:
        queue_lengths = self.queue_manager.get_queue_lengths()
        threads = self._compute_thread_summary()
        self.stats_manager.maybe_record_timeline_point(queue_lengths, threads)
        stats = self.stats_manager.get_snapshot(queue_lengths, threads)
        self.emit(
            EventType.STATISTICS_UPDATED,
            message="Simulation statistics updated.",
            data={"statistics": stats.model_dump(mode="json")},
        )

    def get_statistics_snapshot(self):
        queue_lengths = self.queue_manager.get_queue_lengths()
        threads = self._compute_thread_summary()
        self.stats_manager.maybe_record_timeline_point(queue_lengths, threads)
        return self.stats_manager.get_snapshot(queue_lengths, threads)

    def get_state_snapshot(self) -> SimulationStateSnapshot:
        with self._registry_lock:
            active_cars = [
                r.snapshot()
                for r in self._cars.values()
                if r.state not in (CarState.COMPLETED, CarState.CANCELLED, CarState.ERROR)
            ]
            recent_completed = [r.snapshot() for r in list(self._recent_completed)]

        signals = (
            self._controller.get_signals_dict()
            if self._controller is not None
            else {d.value: "RED" for d in DIRECTIONS_ORDER}
        )
        scheduler = (
            self._controller.get_scheduler_snapshot()
            if self._controller is not None
            else SchedulerSnapshot()
        )

        return SimulationStateSnapshot(
            epoch=self._epoch,
            status=self._status,
            auto_traffic=self._auto_traffic,
            auto_interval_ms=self._auto_interval_ms,
            simulation_speed=self._simulation_speed,
            signals=signals,
            queues=self.queue_manager.get_all_snapshots(),
            mutex=self.sync_manager.get_snapshot(),
            scheduler=scheduler,
            statistics=self.get_statistics_snapshot(),
            active_cars=active_cars,
            recent_completed_cars=recent_completed,
        )
