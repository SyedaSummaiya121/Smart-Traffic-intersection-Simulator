"""Tests for Car entity creation, unique IDs, and dedicated CarWorker thread lifecycle."""

from __future__ import annotations

import threading
import time

from app.models import CarState, Direction, EventType
from app.simulation_engine import SimulationEngine


def test_car_creation_and_unique_ids():
    engine = SimulationEngine()
    try:
        cars = [engine.add_car(Direction.NORTH) for _ in range(15)]
        ids = [c.car_id for c in cars]
        assert len(ids) == len(set(ids)), "All generated car IDs must be unique"
        assert ids[0] == "CAR-0001"
        assert ids[-1] == "CAR-0015"
        assert all(c.thread_id is not None for c in cars)
        assert all(c.direction == Direction.NORTH for c in cars)
    finally:
        engine.shutdown()


def test_concurrent_car_creation_unique_ids():
    engine = SimulationEngine()
    created_ids: list[str] = []
    lock = threading.Lock()

    def spawn(dir_idx: int) -> None:
        direction = list(Direction)[dir_idx % 4]
        car = engine.add_car(direction)
        with lock:
            created_ids.append(car.car_id)

    try:
        threads = [threading.Thread(target=spawn, args=(i,)) for i in range(20)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        assert len(created_ids) == 20
        assert len(set(created_ids)) == 20
    finally:
        engine.shutdown()


def test_car_lifecycle_completion():
    engine = SimulationEngine()
    try:
        engine.set_speed(4.0)
        car = engine.add_car(Direction.EAST)
        engine.start()

        deadline = time.monotonic() + 5.0
        while time.monotonic() < deadline:
            state = engine.get_state_snapshot()
            if state.statistics.cars_served == 1:
                break
            time.sleep(0.05)

        state = engine.get_state_snapshot()
        assert state.statistics.cars_served == 1
        assert len(state.recent_completed_cars) == 1
        completed = state.recent_completed_cars[0]
        assert completed.car_id == car.car_id
        assert completed.state == CarState.COMPLETED
        assert completed.entry_time is not None
        assert completed.exit_time is not None
        assert completed.exit_time >= completed.entry_time

        events = engine.ws_manager.drain_pending_queue()
        event_types = [e.type for e in events]
        assert EventType.THREAD_STARTED in event_types
        assert EventType.CAR_ARRIVED in event_types
        assert EventType.CAR_WAITING in event_types
        assert EventType.CRITICAL_SECTION_ENTERED in event_types
        assert EventType.CRITICAL_SECTION_EXITED in event_types
        assert EventType.CAR_COMPLETED in event_types
    finally:
        engine.shutdown()
