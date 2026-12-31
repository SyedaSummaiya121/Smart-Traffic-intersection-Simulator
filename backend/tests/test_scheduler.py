"""Tests for Round-Robin fairness, empty-queue skipping, and starvation prevention."""

from __future__ import annotations

import time

from app.models import Direction, EventType
from app.simulation_engine import SimulationEngine


def test_round_robin_fairness_and_empty_queue_skipping():
    engine = SimulationEngine()
    try:
        engine.set_speed(4.0)
        # Add cars only on NORTH and WEST (SOUTH and EAST are empty and must be skipped).
        engine.add_car(Direction.NORTH)
        engine.add_car(Direction.NORTH)
        engine.add_car(Direction.WEST)
        engine.add_car(Direction.WEST)

        engine.start()

        deadline = time.monotonic() + 8.0
        while time.monotonic() < deadline:
            if engine.get_state_snapshot().statistics.cars_served == 4:
                break
            time.sleep(0.05)

        assert engine.get_state_snapshot().statistics.cars_served == 4
        events = engine.ws_manager.drain_pending_queue()
        decisions = [e for e in events if e.type == EventType.SCHEDULER_DECISION]
        served_dirs = [e.direction for e in decisions]
        # Strict Round-Robin alternation when both NORTH and WEST have waiting cars:
        assert served_dirs == [Direction.NORTH, Direction.WEST, Direction.NORTH, Direction.WEST]
    finally:
        engine.shutdown()


def test_starvation_prevention_under_continuous_north_traffic():
    engine = SimulationEngine()
    try:
        engine.set_speed(4.0)
        # Flood NORTH with 8 cars, then add 1 SOUTH and 1 EAST car.
        for _ in range(8):
            engine.add_car(Direction.NORTH)
        south_car = engine.add_car(Direction.SOUTH)
        east_car = engine.add_car(Direction.EAST)

        engine.start()

        # SOUTH and EAST must be served in the very first Round-Robin pass,
        # BEFORE all 8 NORTH cars finish!
        deadline = time.monotonic() + 8.0
        while time.monotonic() < deadline:
            snap = engine.get_state_snapshot()
            completed_ids = {c.car_id for c in snap.recent_completed_cars}
            if south_car.car_id in completed_ids and east_car.car_id in completed_ids:
                break
            time.sleep(0.05)

        snap = engine.get_state_snapshot()
        completed_ids = [c.car_id for c in snap.recent_completed_cars]
        assert south_car.car_id in completed_ids
        assert east_car.car_id in completed_ids
        # At most 4 total cars needed to serve NORTH -> SOUTH -> EAST (or even fewer)!
        assert snap.statistics.cars_served <= 5
    finally:
        engine.shutdown()
