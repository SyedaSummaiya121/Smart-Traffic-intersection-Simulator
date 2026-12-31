"""Tests for the four directional FIFO queues and thread-safe QueueManager."""

from __future__ import annotations

import threading

from app.models import DIRECTIONS_ORDER, Direction
from app.queue_manager import QueueManager


def test_four_independent_directional_queues_fifo():
    qm = QueueManager()
    qm.enqueue(Direction.NORTH, "CAR-0001")
    qm.enqueue(Direction.NORTH, "CAR-0002")
    qm.enqueue(Direction.SOUTH, "CAR-0003")
    qm.enqueue(Direction.EAST, "CAR-0004")
    qm.enqueue(Direction.WEST, "CAR-0005")

    assert qm.get_queue_lengths() == {
        "NORTH": 2,
        "SOUTH": 1,
        "EAST": 1,
        "WEST": 1,
    }
    assert qm.total_waiting() == 5

    assert qm.dequeue(Direction.NORTH) == "CAR-0001"
    assert qm.dequeue(Direction.NORTH) == "CAR-0002"
    assert qm.dequeue(Direction.NORTH) is None
    assert qm.dequeue(Direction.SOUTH) == "CAR-0003"
    assert qm.dequeue(Direction.EAST) == "CAR-0004"
    assert qm.dequeue(Direction.WEST) == "CAR-0005"
    assert qm.total_waiting() == 0


def test_remove_car_preserves_fifo_order():
    qm = QueueManager()
    for cid in ("CAR-1", "CAR-2", "CAR-3", "CAR-4"):
        qm.enqueue(Direction.WEST, cid)

    assert qm.remove_car(Direction.WEST, "CAR-2") is True
    assert qm.remove_car(Direction.WEST, "CAR-999") is False
    assert qm.get_snapshot(Direction.WEST).waiting_car_ids == ["CAR-1", "CAR-3", "CAR-4"]
    assert qm.dequeue(Direction.WEST) == "CAR-1"
    assert qm.dequeue(Direction.WEST) == "CAR-3"
    assert qm.dequeue(Direction.WEST) == "CAR-4"


def test_concurrent_enqueue_thread_safety():
    qm = QueueManager()
    per_dir = 50

    def producer(direction: Direction, prefix: str) -> None:
        for i in range(per_dir):
            qm.enqueue(direction, f"{prefix}-{i}")

    threads = [
        threading.Thread(target=producer, args=(d, d.value))
        for d in DIRECTIONS_ORDER
    ]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert qm.total_waiting() == per_dir * 4
    for d in DIRECTIONS_ORDER:
        snap = qm.get_snapshot(d)
        assert snap.count == per_dir
        assert snap.max_length_observed == per_dir
