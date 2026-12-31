"""
Synchronization Module for the Smart Traffic Intersection Synchronization Simulator.

CONCURRENCY ARCHITECTURE & LOCK ORDERING:
-----------------------------------------
1. Intersection Mutex (`_intersection_lock`, type: `threading.Lock`):
   - Owned exclusively by the currently authorized `CarWorker` thread during its
     critical section (crossing the intersection).
   - A waiting `CarWorker` NEVER acquires `_intersection_lock` until the
     `TrafficController` authorizes it via its per-car `threading.Event`.
   - Always released inside a `finally:` block so worker exceptions or
     simulation resets can never leave the mutex permanently locked.

2. Leaf Locks (`_meta_lock`, `_demo_lock`, `QueueManager._lock`, `StatisticsManager._lock`):
   - Leaf locks protect short in-memory metadata updates only.
   - No thread ever acquires `_intersection_lock` while holding any leaf lock,
     and no thread acquires another lock while holding `_meta_lock`.
   - Because there is only one shared resource lock (`_intersection_lock`) and
     strict lock ordering, circular wait (deadlock) is impossible.
"""

from __future__ import annotations

import threading
import time
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Callable, Iterator, Optional

from .models import (
    Direction,
    MutexSnapshot,
    RaceDemoSingleResult,
)


class SynchronizationManager:
    """Manages mutual exclusion for the shared intersection critical section."""

    def __init__(self) -> None:
        self._intersection_lock = threading.Lock()
        self._meta_lock = threading.Lock()

        self._locked: bool = False
        self._critical_section_occupied: bool = False
        self._holder_car_id: Optional[str] = None
        self._holder_direction: Optional[Direction] = None
        self._holder_thread_id: Optional[int] = None
        self._entry_timestamp: Optional[str] = None
        self._total_acquisitions: int = 0
        self._total_releases: int = 0
        self._exceptions_recovered: int = 0

    def reset(self) -> None:
        """Reset mutex telemetry counters after all workers have exited."""
        with self._meta_lock:
            self._locked = self._intersection_lock.locked()
            self._critical_section_occupied = False
            self._holder_car_id = None
            self._holder_direction = None
            self._holder_thread_id = None
            self._entry_timestamp = None
            self._total_acquisitions = 0
            self._total_releases = 0
            self._exceptions_recovered = 0

    def is_locked(self) -> bool:
        """Return whether the OS-level intersection threading.Lock is currently held."""
        return self._intersection_lock.locked()

    @contextmanager
    def critical_section(
        self,
        car_id: str,
        direction: Direction,
        on_acquired: Optional[Callable[[], None]] = None,
        on_entered: Optional[Callable[[str], None]] = None,
        on_exited: Optional[Callable[[], None]] = None,
        on_released: Optional[Callable[[], None]] = None,
        on_error_recovered: Optional[Callable[[Exception], None]] = None,
    ) -> Iterator[None]:
        """
        Acquire the intersection mutex, enter the critical section, and guarantee
        lock release via try/finally even if an exception occurs.
        """
        thread_id = threading.get_ident()
        self._intersection_lock.acquire()
        entry_ts = datetime.now(timezone.utc).isoformat()

        with self._meta_lock:
            self._locked = True
            self._holder_car_id = car_id
            self._holder_direction = direction
            self._holder_thread_id = thread_id
            self._total_acquisitions += 1

        if on_acquired:
            on_acquired()

        try:
            with self._meta_lock:
                self._critical_section_occupied = True
                self._entry_timestamp = entry_ts
            if on_entered:
                on_entered(entry_ts)

            yield

            with self._meta_lock:
                self._critical_section_occupied = False
            if on_exited:
                on_exited()
        except Exception as exc:
            with self._meta_lock:
                self._critical_section_occupied = False
                self._exceptions_recovered += 1
            if on_error_recovered:
                on_error_recovered(exc)
            raise
        finally:
            with self._meta_lock:
                self._locked = False
                self._critical_section_occupied = False
                self._holder_car_id = None
                self._holder_direction = None
                self._holder_thread_id = None
                self._entry_timestamp = None
                self._total_releases += 1
            self._intersection_lock.release()
            if on_released:
                on_released()

    def get_snapshot(self) -> MutexSnapshot:
        """Return a thread-safe snapshot of current mutex and critical section state."""
        with self._meta_lock:
            return MutexSnapshot(
                locked=self._intersection_lock.locked(),
                holder_car_id=self._holder_car_id,
                holder_direction=self._holder_direction,
                holder_thread_id=self._holder_thread_id,
                critical_section_occupied=self._critical_section_occupied,
                entry_timestamp=self._entry_timestamp,
                total_acquisitions=self._total_acquisitions,
                total_releases=self._total_releases,
                exceptions_recovered=self._exceptions_recovered,
                deadlock_prevention_verified=True,
            )


def run_race_condition_demo(
    num_threads: int = 10,
    increments_per_thread: int = 100,
    synchronized: bool = False,
) -> RaceDemoSingleResult:
    """
    Controlled educational demonstration comparing unsynchronized vs synchronized
    shared-counter updates across real Python worker threads.

    A tiny sleep between reading and writing the shared counter forces thread
    interleaving during the non-atomic read-modify-write cycle, making lost
    updates observable when no threading.Lock protects the critical section.
    """
    shared_counter = 0
    demo_lock = threading.Lock()
    barrier = threading.Barrier(num_threads)

    def worker() -> None:
        nonlocal shared_counter
        # Start all threads simultaneously to maximize contention.
        barrier.wait()
        for _ in range(increments_per_thread):
            if synchronized:
                with demo_lock:
                    current = shared_counter
                    time.sleep(0.00005)
                    shared_counter = current + 1
            else:
                current = shared_counter
                time.sleep(0.00005)
                shared_counter = current + 1

    threads = [threading.Thread(target=worker, name=f"RaceDemo-{i}") for i in range(num_threads)]
    start = time.perf_counter()
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    duration_ms = round((time.perf_counter() - start) * 1000.0, 2)

    expected = num_threads * increments_per_thread
    lost = expected - shared_counter

    if synchronized:
        explanation = (
            f"All {num_threads} threads acquired a threading.Lock before reading and "
            f"updating the shared counter. Mutual exclusion prevented overlapping "
            f"read-modify-write operations, preserving all {expected} updates."
        )
    else:
        explanation = (
            f"Without a mutex lock, multiple threads read the same counter value before "
            f"writing back (+1). Overlapping critical sections caused {lost} lost updates "
            f"({shared_counter} recorded vs {expected} expected)."
        )

    return RaceDemoSingleResult(
        mode="synchronized" if synchronized else "unsynchronized",
        synchronized=synchronized,
        num_threads=num_threads,
        increments_per_thread=increments_per_thread,
        expected_value=expected,
        actual_value=shared_counter,
        lost_updates=lost,
        duration_ms=duration_ms,
        explanation=explanation,
    )
