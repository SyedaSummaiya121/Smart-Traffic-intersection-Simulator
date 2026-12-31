"""
Car Entity & CarWorker Thread.

Each arriving vehicle is represented by a dedicated Python `threading.Thread`
(`CarWorker`). The worker follows the lifecycle:
  ARRIVED -> WAITING -> AUTHORIZED -> CROSSING -> COMPLETED (or CANCELLED / ERROR).

CRITICAL CONCURRENCY INVARIANT:
A CarWorker NEVER holds the intersection mutex while waiting for scheduler
authorization. It waits on its personal `authorization_event` (`threading.Event`),
and only acquires `SynchronizationManager.critical_section(...)` once selected by
the TrafficController.
"""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass, field
from typing import Callable, Optional

from .config import DEFAULT_CONFIG
from .models import CarSnapshot, CarState, Direction, EventType
from .queue_manager import QueueManager
from .statistics_manager import StatisticsManager
from .synchronization import SynchronizationManager

CAR_COLORS = [
    "#38bdf8",  # sky cyan
    "#60a5fa",  # blue
    "#34d399",  # emerald
    "#fbbf24",  # amber
    "#f472b6",  # pink
    "#a78bfa",  # violet
    "#fb923c",  # orange
]


@dataclass
class CarRecord:
    """Thread-safe mutable state record for a simulated vehicle."""

    car_id: str
    direction: Direction
    color: str
    simulate_error: bool = False
    state: CarState = CarState.ARRIVED
    thread_id: Optional[int] = None
    thread_name: Optional[str] = None
    arrival_time: float = field(default_factory=time.monotonic)
    wait_start_time: Optional[float] = None
    authorized_time: Optional[float] = None
    entry_time: Optional[float] = None
    exit_time: Optional[float] = None
    completion_time: Optional[float] = None
    crossing_progress: float = 0.0
    error_message: Optional[str] = None
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def update(self, **kwargs: object) -> None:
        with self._lock:
            for key, value in kwargs.items():
                setattr(self, key, value)

    def get_waiting_duration_ms(self) -> float:
        with self._lock:
            if self.wait_start_time is None:
                return 0.0
            end = self.entry_time if self.entry_time is not None else time.monotonic()
            return max(0.0, round((end - self.wait_start_time) * 1000.0, 1))

    def snapshot(self) -> CarSnapshot:
        with self._lock:
            if self.wait_start_time is None:
                wait_ms = 0.0
            else:
                end = self.entry_time if self.entry_time is not None else time.monotonic()
                wait_ms = max(0.0, round((end - self.wait_start_time) * 1000.0, 1))
            return CarSnapshot(
                car_id=self.car_id,
                direction=self.direction,
                state=self.state,
                thread_id=self.thread_id,
                thread_name=self.thread_name,
                color=self.color,
                arrival_time=self.arrival_time,
                wait_start_time=self.wait_start_time,
                authorized_time=self.authorized_time,
                entry_time=self.entry_time,
                exit_time=self.exit_time,
                completion_time=self.completion_time,
                waiting_duration_ms=wait_ms,
                crossing_progress=round(self.crossing_progress, 3),
                error_message=self.error_message,
            )


class CarWorker(threading.Thread):
    """Dedicated OS thread representing one vehicle navigating the intersection."""

    def __init__(
        self,
        record: CarRecord,
        epoch: int,
        queue_manager: QueueManager,
        sync_manager: SynchronizationManager,
        stats_manager: StatisticsManager,
        running_event: threading.Event,
        cancel_event: threading.Event,
        crossing_done_event: threading.Event,
        get_speed: Callable[[], float],
        emit: Callable[..., None],
        on_finished: Callable[[CarWorker], None],
    ) -> None:
        super().__init__(name=f"CarWorker-{record.car_id}", daemon=True)
        self.record = record
        self.epoch = epoch
        self._queue_manager = queue_manager
        self._sync_manager = sync_manager
        self._stats_manager = stats_manager
        self._running_event = running_event
        self._cancel_event = cancel_event
        self._crossing_done_event = crossing_done_event
        self._get_speed = get_speed
        self._emit = emit
        self._on_finished = on_finished

        # Signaled exclusively by TrafficController when this car is next in Round-Robin.
        self.authorization_event = threading.Event()

    def authorize(self) -> None:
        """Called by TrafficController to grant permission to enter the critical section."""
        self.record.update(state=CarState.AUTHORIZED, authorized_time=time.monotonic())
        self.authorization_event.set()

    def wake_for_cancel(self) -> None:
        """Unblock the worker immediately if it is waiting during reset/shutdown."""
        self.authorization_event.set()

    def run(self) -> None:
        tid = threading.get_ident()
        self.record.update(thread_id=tid, thread_name=self.name)

        try:
            if self._cancel_event.is_set():
                self.record.update(state=CarState.CANCELLED)
                return

            self._emit(
                EventType.THREAD_STARTED,
                car_id=self.record.car_id,
                direction=self.record.direction,
                message=f"Worker thread {self.name} (TID {tid}) started.",
                data={"thread_id": tid, "thread_name": self.name, "car": self.record.snapshot().model_dump(mode="json")},
                epoch=self.epoch,
            )
            self._emit(
                EventType.CAR_ARRIVED,
                car_id=self.record.car_id,
                direction=self.record.direction,
                message=f"{self.record.car_id} arrived from {self.record.direction.value}.",
                data={"car": self.record.snapshot().model_dump(mode="json")},
                epoch=self.epoch,
            )

            # Join directional FIFO queue.
            wait_start = time.monotonic()
            self.record.update(state=CarState.WAITING, wait_start_time=wait_start)
            q_snapshot = self._queue_manager.enqueue(self.record.direction, self.record.car_id)

            self._emit(
                EventType.CAR_WAITING,
                car_id=self.record.car_id,
                direction=self.record.direction,
                message=f"{self.record.car_id} entered {self.record.direction.value} FIFO queue (position #{q_snapshot.count}).",
                data={"car": self.record.snapshot().model_dump(mode="json"), "queue_position": q_snapshot.count},
                epoch=self.epoch,
            )
            self._emit(
                EventType.QUEUE_UPDATED,
                direction=self.record.direction,
                message=f"{self.record.direction.value} queue updated ({q_snapshot.count} waiting).",
                data={"queues": self._queue_manager.get_all_snapshots_dict() if hasattr(self._queue_manager, "get_all_snapshots_dict") else {k: v.model_dump(mode="json") for k, v in self._queue_manager.get_all_snapshots().items()}},
                epoch=self.epoch,
            )
            self._emit(
                EventType.THREAD_WAITING,
                car_id=self.record.car_id,
                direction=self.record.direction,
                message=f"Thread {self.name} waiting on authorization signal (no mutex held).",
                data={"thread_id": tid},
                epoch=self.epoch,
            )

            # Wait until authorized by TrafficController OR cancelled.
            while not self.authorization_event.is_set():
                if self._cancel_event.is_set():
                    self._queue_manager.remove_car(self.record.direction, self.record.car_id)
                    self.record.update(state=CarState.CANCELLED)
                    return
                self.authorization_event.wait(timeout=DEFAULT_CONFIG.worker_poll_interval_s)

            # Wait if paused before entering critical section.
            while not self._running_event.is_set():
                if self._cancel_event.is_set():
                    self.record.update(state=CarState.CANCELLED)
                    return
                self._running_event.wait(timeout=DEFAULT_CONFIG.worker_poll_interval_s)

            if self._cancel_event.is_set():
                self.record.update(state=CarState.CANCELLED)
                return

            # Enter the mutex-protected critical section.
            self._cross_intersection(tid)

        except Exception as exc:
            # Recover gracefully; mutex has already been released by critical_section's finally block.
            self.record.update(state=CarState.ERROR, error_message=str(exc))
            self._emit(
                EventType.SIMULATION_ERROR,
                car_id=self.record.car_id,
                direction=self.record.direction,
                message=f"Worker exception on {self.record.car_id}: {exc}. Lock safely released via try/finally.",
                data={"error": str(exc), "thread_id": tid, "mutex_locked": self._sync_manager.is_locked()},
                epoch=self.epoch,
            )
        finally:
            self._crossing_done_event.set()
            self._on_finished(self)

    def _cross_intersection(self, tid: int) -> None:
        """Acquire mutex, cross intersection smoothly while respecting pause/cancel, and release."""
        crossing_completed = False

        def on_acquired() -> None:
            self._emit(
                EventType.LOCK_ACQUIRED,
                car_id=self.record.car_id,
                direction=self.record.direction,
                message=f"{self.record.car_id} (TID {tid}) acquired intersection mutex lock.",
                data={"thread_id": tid, "mutex": self._sync_manager.get_snapshot().model_dump(mode="json")},
                epoch=self.epoch,
            )

        def on_entered(entry_ts: str) -> None:
            now = time.monotonic()
            self.record.update(state=CarState.CROSSING, entry_time=now, crossing_progress=0.0)
            self._emit(
                EventType.CRITICAL_SECTION_ENTERED,
                car_id=self.record.car_id,
                direction=self.record.direction,
                message=f"{self.record.car_id} entered critical section from {self.record.direction.value}.",
                data={
                    "entry_timestamp": entry_ts,
                    "car": self.record.snapshot().model_dump(mode="json"),
                    "mutex": self._sync_manager.get_snapshot().model_dump(mode="json"),
                },
                epoch=self.epoch,
            )

        def on_exited() -> None:
            self.record.update(exit_time=time.monotonic(), crossing_progress=1.0)
            self._emit(
                EventType.CRITICAL_SECTION_EXITED,
                car_id=self.record.car_id,
                direction=self.record.direction,
                message=f"{self.record.car_id} exited critical section.",
                data={"car": self.record.snapshot().model_dump(mode="json")},
                epoch=self.epoch,
            )

        def on_released() -> None:
            self._emit(
                EventType.LOCK_RELEASED,
                car_id=self.record.car_id,
                direction=self.record.direction,
                message=f"{self.record.car_id} (TID {tid}) released intersection mutex lock.",
                data={"thread_id": tid, "mutex": self._sync_manager.get_snapshot().model_dump(mode="json")},
                epoch=self.epoch,
            )

        with self._sync_manager.critical_section(
            car_id=self.record.car_id,
            direction=self.record.direction,
            on_acquired=on_acquired,
            on_entered=on_entered,
            on_exited=on_exited,
            on_released=on_released,
        ):
            # Simulate progressive crossing in small slices so Pause and Reset stay instant.
            progress = 0.0
            last_tick = time.monotonic()

            while progress < 1.0:
                if self._cancel_event.is_set():
                    self.record.update(state=CarState.CANCELLED)
                    return

                if not self._running_event.is_set():
                    # Paused mid-crossing: wait without advancing progress.
                    self._running_event.wait(timeout=DEFAULT_CONFIG.worker_poll_interval_s)
                    last_tick = time.monotonic()
                    continue

                time.sleep(DEFAULT_CONFIG.worker_poll_interval_s)
                now = time.monotonic()
                dt = now - last_tick
                last_tick = now

                speed = max(DEFAULT_CONFIG.min_speed, self._get_speed())
                duration = DEFAULT_CONFIG.base_crossing_duration_s / speed
                progress = min(1.0, progress + (dt / max(0.1, duration)))
                self.record.update(crossing_progress=progress)

                # Trigger optional educational fault halfway through crossing.
                if self.record.simulate_error and progress >= 0.45:
                    raise RuntimeError("Simulated crossing fault inside critical section")

            crossing_completed = True
            self._emit(
                EventType.CAR_CROSSED,
                car_id=self.record.car_id,
                direction=self.record.direction,
                message=f"{self.record.car_id} finished crossing intersection.",
                data={"car": self.record.snapshot().model_dump(mode="json")},
                epoch=self.epoch,
            )

        if crossing_completed and not self._cancel_event.is_set():
            completion_time = time.monotonic()
            self.record.update(state=CarState.COMPLETED, completion_time=completion_time)
            wait_ms = self.record.get_waiting_duration_ms()
            self._stats_manager.record_car_served(self.record.direction, wait_ms)

            self._emit(
                EventType.CAR_COMPLETED,
                car_id=self.record.car_id,
                direction=self.record.direction,
                message=f"{self.record.car_id} completed journey (wait: {wait_ms:.0f} ms).",
                data={"car": self.record.snapshot().model_dump(mode="json"), "waiting_duration_ms": wait_ms},
                epoch=self.epoch,
            )
