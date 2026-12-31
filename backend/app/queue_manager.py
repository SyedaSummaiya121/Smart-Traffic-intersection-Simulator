"""
Thread-Safe Directional Queue Manager.

Maintains four independent FIFO queues (North, South, East, West) backed by
Python's `queue.Queue`, along with synchronized inspection snapshots so the
UI and scheduler can observe queue lengths and waiting car IDs safely.
"""

from __future__ import annotations

import queue
import threading
from typing import Dict, List, Optional

from .models import DIRECTIONS_ORDER, Direction, QueueSnapshot


class DirectionalQueue:
    """Thread-safe FIFO queue for a single road direction."""

    def __init__(self, direction: Direction) -> None:
        self.direction = direction
        self._queue: queue.Queue[str] = queue.Queue()
        self._lock = threading.Lock()
        self._waiting_ids: List[str] = []
        self._total_enqueued: int = 0
        self._total_dequeued: int = 0
        self._max_length_observed: int = 0

    def enqueue(self, car_id: str) -> QueueSnapshot:
        """Push a car ID into the FIFO queue in a thread-safe manner."""
        with self._lock:
            self._queue.put(car_id)
            self._waiting_ids.append(car_id)
            self._total_enqueued += 1
            if len(self._waiting_ids) > self._max_length_observed:
                self._max_length_observed = len(self._waiting_ids)
            return self._build_snapshot_unlocked()

    def dequeue(self) -> Optional[str]:
        """Pop the oldest waiting car ID (FIFO) or return None if empty."""
        with self._lock:
            if self._queue.empty():
                return None
            car_id = self._queue.get_nowait()
            if self._waiting_ids and self._waiting_ids[0] == car_id:
                self._waiting_ids.pop(0)
            elif car_id in self._waiting_ids:
                self._waiting_ids.remove(car_id)
            self._total_dequeued += 1
            return car_id

    def remove(self, car_id: str) -> bool:
        """Remove a specific cancelled car from the queue while preserving FIFO order."""
        with self._lock:
            if car_id not in self._waiting_ids:
                return False
            # Rebuild the underlying queue.Queue without the cancelled car.
            items: List[str] = []
            while not self._queue.empty():
                try:
                    item = self._queue.get_nowait()
                    if item != car_id:
                        items.append(item)
                except queue.Empty:
                    break
            for item in items:
                self._queue.put(item)
            self._waiting_ids = items
            return True

    def is_empty(self) -> bool:
        with self._lock:
            return self._queue.empty()

    def size(self) -> int:
        with self._lock:
            return len(self._waiting_ids)

    def clear(self) -> None:
        with self._lock:
            while not self._queue.empty():
                try:
                    self._queue.get_nowait()
                except queue.Empty:
                    break
            self._waiting_ids.clear()
            self._total_enqueued = 0
            self._total_dequeued = 0
            self._max_length_observed = 0

    def snapshot(self) -> QueueSnapshot:
        with self._lock:
            return self._build_snapshot_unlocked()

    def _build_snapshot_unlocked(self) -> QueueSnapshot:
        return QueueSnapshot(
            direction=self.direction,
            count=len(self._waiting_ids),
            waiting_car_ids=list(self._waiting_ids),
            total_enqueued=self._total_enqueued,
            total_dequeued=self._total_dequeued,
            max_length_observed=self._max_length_observed,
        )


class QueueManager:
    """Coordinates all four independent directional FIFO queues."""

    def __init__(self) -> None:
        self._queues: Dict[Direction, DirectionalQueue] = {
            direction: DirectionalQueue(direction) for direction in DIRECTIONS_ORDER
        }

    def enqueue(self, direction: Direction, car_id: str) -> QueueSnapshot:
        return self._queues[direction].enqueue(car_id)

    def dequeue(self, direction: Direction) -> Optional[str]:
        return self._queues[direction].dequeue()

    def remove_car(self, direction: Direction, car_id: str) -> bool:
        return self._queues[direction].remove(car_id)

    def is_empty(self, direction: Direction) -> bool:
        return self._queues[direction].is_empty()

    def total_waiting(self) -> int:
        return sum(q.size() for q in self._queues.values())

    def get_queue_lengths(self) -> Dict[str, int]:
        return {d.value: self._queues[d].size() for d in DIRECTIONS_ORDER}

    def get_snapshot(self, direction: Direction) -> QueueSnapshot:
        return self._queues[direction].snapshot()

    def get_all_snapshots(self) -> Dict[str, QueueSnapshot]:
        return {d.value: self._queues[d].snapshot() for d in DIRECTIONS_ORDER}

    def clear_all(self) -> None:
        for q in self._queues.values():
            q.clear()
