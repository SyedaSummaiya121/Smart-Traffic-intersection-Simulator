"""
Thread-Safe Statistics Manager.

Tracks arrival counts, served counts, per-direction statistics, waiting durations,
thread lifecycle totals, active simulation clock (excluding paused intervals),
and time-series history for Recharts analytics.
"""

from __future__ import annotations

import threading
import time
from collections import deque
from datetime import datetime, timezone
from typing import Deque, Dict, List

from .config import DEFAULT_CONFIG
from .models import (
    DIRECTIONS_ORDER,
    Direction,
    StatisticsSnapshot,
    ThreadSummary,
    TimelinePoint,
)


class StatisticsManager:
    """Thread-safe metrics aggregator for the simulation."""

    def __init__(self, timeline_limit: int = DEFAULT_CONFIG.timeline_history_size) -> None:
        self._lock = threading.Lock()
        self._timeline_limit = timeline_limit
        self._reset_unlocked()

    def _reset_unlocked(self) -> None:
        self._total_cars: int = 0
        self._cars_served: int = 0
        self._wait_times_ms: List[float] = []
        self._max_wait_ms: float = 0.0
        self._served_by_dir: Dict[Direction, int] = {d: 0 for d in DIRECTIONS_ORDER}
        self._wait_by_dir_ms: Dict[Direction, List[float]] = {d: [] for d in DIRECTIONS_ORDER}
        self._timeline: Deque[TimelinePoint] = deque(maxlen=self._timeline_limit)

        # Simulation clock tracking (accumulates only while RUNNING).
        self._accumulated_run_s: float = 0.0
        self._running_since: float | None = None
        self._last_timeline_record_s: float = -1.0

    def reset(self) -> None:
        with self._lock:
            self._reset_unlocked()

    def on_simulation_started(self) -> None:
        with self._lock:
            if self._running_since is None:
                self._running_since = time.monotonic()

    def on_simulation_paused(self) -> None:
        with self._lock:
            if self._running_since is not None:
                self._accumulated_run_s += time.monotonic() - self._running_since
                self._running_since = None

    def get_clock_seconds(self) -> float:
        with self._lock:
            return self._get_clock_unlocked()

    def _get_clock_unlocked(self) -> float:
        if self._running_since is None:
            return round(self._accumulated_run_s, 2)
        return round(self._accumulated_run_s + (time.monotonic() - self._running_since), 2)

    def record_car_arrived(self) -> None:
        with self._lock:
            self._total_cars += 1

    def record_car_served(self, direction: Direction, waiting_duration_ms: float) -> None:
        with self._lock:
            self._cars_served += 1
            self._served_by_dir[direction] += 1
            self._wait_times_ms.append(waiting_duration_ms)
            self._wait_by_dir_ms[direction].append(waiting_duration_ms)
            if waiting_duration_ms > self._max_wait_ms:
                self._max_wait_ms = waiting_duration_ms

    def maybe_record_timeline_point(
        self,
        queue_lengths: Dict[str, int],
        threads: ThreadSummary,
        force: bool = False,
    ) -> None:
        with self._lock:
            elapsed = self._get_clock_unlocked()
            if not force and (elapsed - self._last_timeline_record_s) < 0.8:
                return
            self._last_timeline_record_s = elapsed
            avg_wait = (
                round(sum(self._wait_times_ms) / len(self._wait_times_ms), 1)
                if self._wait_times_ms
                else 0.0
            )
            self._timeline.append(
                TimelinePoint(
                    timestamp=datetime.now(timezone.utc).isoformat(),
                    elapsed_s=elapsed,
                    cars_served=self._cars_served,
                    cars_waiting=sum(queue_lengths.values()),
                    avg_wait_ms=avg_wait,
                    active_threads=threads.active_threads,
                )
            )

    def get_snapshot(
        self,
        queue_lengths: Dict[str, int],
        threads: ThreadSummary,
    ) -> StatisticsSnapshot:
        with self._lock:
            avg_wait = (
                round(sum(self._wait_times_ms) / len(self._wait_times_ms), 1)
                if self._wait_times_ms
                else 0.0
            )
            avg_by_dir: Dict[str, float] = {}
            for d in DIRECTIONS_ORDER:
                waits = self._wait_by_dir_ms[d]
                avg_by_dir[d.value] = round(sum(waits) / len(waits), 1) if waits else 0.0

            return StatisticsSnapshot(
                total_cars=self._total_cars,
                cars_served=self._cars_served,
                cars_waiting=sum(queue_lengths.values()),
                average_waiting_time_ms=avg_wait,
                max_waiting_time_ms=round(self._max_wait_ms, 1),
                cars_served_by_direction={d.value: self._served_by_dir[d] for d in DIRECTIONS_ORDER},
                average_waiting_time_by_direction_ms=avg_by_dir,
                queue_lengths=dict(queue_lengths),
                threads=threads,
                simulation_clock_seconds=self._get_clock_unlocked(),
                timeline=list(self._timeline),
            )
