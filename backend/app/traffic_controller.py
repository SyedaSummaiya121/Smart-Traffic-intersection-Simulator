"""
Round-Robin Traffic Controller Thread.

Selects the next eligible direction fairly using a rotating direction pointer
(NORTH -> SOUTH -> EAST -> WEST), skips empty queues so no time is wasted,
transitions traffic signals (RED / YELLOW / GREEN), dequeues the head car
(FIFO), and wakes that car's dedicated `CarWorker` thread via `authorize()`.
"""

from __future__ import annotations

import threading
import time
from typing import Callable, Dict, Optional

from .car import CarWorker
from .config import DEFAULT_CONFIG
from .models import (
    DIRECTIONS_ORDER,
    Direction,
    EventType,
    SchedulerSnapshot,
    SignalColor,
)
from .queue_manager import QueueManager


class TrafficController(threading.Thread):
    """Dedicated controller thread enforcing fair Round-Robin directional scheduling."""

    def __init__(
        self,
        epoch: int,
        queue_manager: QueueManager,
        running_event: threading.Event,
        cancel_event: threading.Event,
        crossing_done_event: threading.Event,
        get_worker: Callable[[str], Optional[CarWorker]],
        get_speed: Callable[[], float],
        emit: Callable[..., None],
        on_after_serve: Callable[[], None],
    ) -> None:
        super().__init__(name=f"TrafficController-Epoch-{epoch}", daemon=True)
        self.epoch = epoch
        self._queue_manager = queue_manager
        self._running_event = running_event
        self._cancel_event = cancel_event
        self._crossing_done_event = crossing_done_event
        self._get_worker = get_worker
        self._get_speed = get_speed
        self._emit = emit
        self._on_after_serve = on_after_serve

        self._state_lock = threading.Lock()
        self._pointer_index: int = 0
        self._active_green: Optional[Direction] = None
        self._signals: Dict[Direction, SignalColor] = {
            d: SignalColor.RED for d in DIRECTIONS_ORDER
        }
        self._last_decision_reason: str = "Controller initialized; ready to schedule."
        self._cycles_completed: int = 0

    def get_signals_dict(self) -> Dict[str, SignalColor]:
        with self._state_lock:
            return {d.value: self._signals[d] for d in DIRECTIONS_ORDER}

    def get_scheduler_snapshot(self) -> SchedulerSnapshot:
        with self._state_lock:
            return SchedulerSnapshot(
                pointer_direction=DIRECTIONS_ORDER[self._pointer_index],
                active_green_direction=self._active_green,
                last_decision_reason=self._last_decision_reason,
                cycles_completed=self._cycles_completed,
            )

    def _set_signal(self, direction: Direction, color: SignalColor, reason: str) -> None:
        with self._state_lock:
            prev = self._signals[direction]
            if prev == color:
                return
            self._signals[direction] = color
            if color == SignalColor.GREEN:
                self._active_green = direction
            elif self._active_green == direction and color != SignalColor.GREEN:
                self._active_green = None
            signals_payload = {d.value: self._signals[d].value for d in DIRECTIONS_ORDER}

        self._emit(
            EventType.SIGNAL_CHANGED,
            direction=direction,
            message=f"{direction.value} signal changed {prev.value} -> {color.value} ({reason}).",
            data={"signals": signals_payload, "previous": prev.value, "current": color.value},
            epoch=self.epoch,
        )

    def _sleep_interruptible(self, duration_s: float) -> bool:
        """Sleep up to `duration_s` while remaining responsive to pause/cancel. Returns False if cancelled."""
        remaining = duration_s
        while remaining > 0:
            if self._cancel_event.is_set():
                return False
            if not self._running_event.is_set():
                self._running_event.wait(timeout=DEFAULT_CONFIG.worker_poll_interval_s)
                continue
            step = min(remaining, DEFAULT_CONFIG.worker_poll_interval_s)
            time.sleep(step)
            remaining -= step
        return not self._cancel_event.is_set()

    def run(self) -> None:
        while not self._cancel_event.is_set():
            # Respect pause state cleanly.
            if not self._running_event.is_set():
                self._running_event.wait(timeout=DEFAULT_CONFIG.worker_poll_interval_s)
                continue

            selected_idx, selected_dir, skipped = self._pick_next_non_empty_direction()
            if selected_dir is None:
                # No cars waiting anywhere right now.
                time.sleep(DEFAULT_CONFIG.worker_poll_interval_s)
                continue

            # Transition traffic lights cleanly when changing active direction.
            with self._state_lock:
                prev_green = self._active_green

            if prev_green is not None and prev_green != selected_dir:
                self._set_signal(prev_green, SignalColor.YELLOW, "clearing phase")
                speed = max(DEFAULT_CONFIG.min_speed, self._get_speed())
                if not self._sleep_interruptible(DEFAULT_CONFIG.base_yellow_duration_s / speed):
                    break
                self._set_signal(prev_green, SignalColor.RED, "phase ended")

            if self._cancel_event.is_set():
                break

            self._set_signal(selected_dir, SignalColor.GREEN, "Round-Robin turn")

            # Dequeue head car in strict FIFO order.
            car_id = self._queue_manager.dequeue(selected_dir)
            if car_id is None:
                # Queue became empty due to cancellation; advance pointer.
                self._advance_pointer(selected_idx)
                continue

            skipped_text = (
                f"skipped empty [{', '.join(d.value for d in skipped)}]; "
                if skipped
                else ""
            )
            reason = (
                f"Round-Robin selected {selected_dir.value} ({skipped_text}"
                f"dequeued {car_id})."
            )
            with self._state_lock:
                self._last_decision_reason = reason

            self._emit(
                EventType.QUEUE_UPDATED,
                direction=selected_dir,
                car_id=car_id,
                message=f"{car_id} dequeued from {selected_dir.value} FIFO queue.",
                data={"queues": {k: v.model_dump(mode="json") for k, v in self._queue_manager.get_all_snapshots().items()}},
                epoch=self.epoch,
            )
            self._emit(
                EventType.SCHEDULER_DECISION,
                direction=selected_dir,
                car_id=car_id,
                message=reason,
                data={
                    "selected_direction": selected_dir.value,
                    "skipped_directions": [d.value for d in skipped],
                    "pointer_before": DIRECTIONS_ORDER[self._pointer_index].value,
                    "car_id": car_id,
                },
                epoch=self.epoch,
            )

            worker = self._get_worker(car_id)
            if worker is None:
                self._advance_pointer(selected_idx)
                continue

            # Clear done flag BEFORE waking worker so we never miss completion.
            self._crossing_done_event.clear()
            worker.authorize()

            # Wait for worker to finish crossing (and release mutex) before scheduling next car.
            while not self._crossing_done_event.is_set():
                if self._cancel_event.is_set():
                    break
                self._crossing_done_event.wait(timeout=DEFAULT_CONFIG.worker_poll_interval_s)

            if self._cancel_event.is_set():
                break

            self._advance_pointer(selected_idx)
            self._on_after_serve()

    def _pick_next_non_empty_direction(self):
        with self._state_lock:
            start_idx = self._pointer_index

        skipped = []
        for offset in range(len(DIRECTIONS_ORDER)):
            idx = (start_idx + offset) % len(DIRECTIONS_ORDER)
            direction = DIRECTIONS_ORDER[idx]
            if not self._queue_manager.is_empty(direction):
                return idx, direction, skipped
            skipped.append(direction)
        return None, None, skipped

    def _advance_pointer(self, served_index: int) -> None:
        with self._state_lock:
            next_idx = (served_index + 1) % len(DIRECTIONS_ORDER)
            if next_idx <= served_index:
                self._cycles_completed += 1
            self._pointer_index = next_idx
