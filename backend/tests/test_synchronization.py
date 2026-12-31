"""Tests for mutex mutual exclusion, critical-section protection, exception recovery, and race demo."""

from __future__ import annotations

import threading
import time

import pytest

from app.models import Direction
from app.synchronization import SynchronizationManager, run_race_condition_demo


def test_mutex_mutual_exclusion_and_critical_section():
    sync = SynchronizationManager()
    active_inside = 0
    max_concurrent_inside = 0
    counter_lock = threading.Lock()
    barrier = threading.Barrier(8)

    def worker(idx: int) -> None:
        nonlocal active_inside, max_concurrent_inside
        barrier.wait()
        with sync.critical_section(f"CAR-{idx:04d}", Direction.NORTH):
            with counter_lock:
                active_inside += 1
                max_concurrent_inside = max(max_concurrent_inside, active_inside)
            time.sleep(0.015)
            with counter_lock:
                active_inside -= 1

    threads = [threading.Thread(target=worker, args=(i,)) for i in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert max_concurrent_inside == 1, "Only one thread may occupy critical section at a time"
    assert sync.is_locked() is False
    snap = sync.get_snapshot()
    assert snap.total_acquisitions == 8
    assert snap.total_releases == 8
    assert snap.critical_section_occupied is False


def test_safe_lock_release_after_exception():
    sync = SynchronizationManager()
    recovered_flag = False

    def on_recovered(_exc: Exception) -> None:
        nonlocal recovered_flag
        recovered_flag = True

    with pytest.raises(RuntimeError, match="Simulated fault"):
        with sync.critical_section(
            "CAR-FAULT",
            Direction.SOUTH,
            on_error_recovered=on_recovered,
        ):
            assert sync.is_locked() is True
            raise RuntimeError("Simulated fault")

    # Lock MUST be released and subsequent threads must be able to acquire it without deadlock.
    assert recovered_flag is True
    assert sync.is_locked() is False
    snap = sync.get_snapshot()
    assert snap.exceptions_recovered == 1
    assert snap.total_acquisitions == 1
    assert snap.total_releases == 1

    with sync.critical_section("CAR-NEXT", Direction.EAST):
        assert sync.is_locked() is True
    assert sync.is_locked() is False


def test_race_condition_demo_synchronized_vs_unsynchronized():
    unsync = run_race_condition_demo(num_threads=12, increments_per_thread=60, synchronized=False)
    sync = run_race_condition_demo(num_threads=12, increments_per_thread=60, synchronized=True)

    assert sync.expected_value == 720
    assert sync.actual_value == 720
    assert sync.lost_updates == 0

    assert unsync.expected_value == 720
    assert unsync.actual_value < unsync.expected_value
    assert unsync.lost_updates > 0
