"""End-to-end tests for simulation engine controls, reset cleanup, REST API, and WebSocket events."""

from __future__ import annotations

import time

from fastapi.testclient import TestClient

from app.main import app, engine
from app.models import Direction, EventType, SimulationStatus


def test_pause_resume_and_reset_cleanup():
    engine.reset()
    try:
        engine.set_speed(4.0)
        for d in Direction:
            engine.add_car(d)

        snap = engine.start()
        assert snap.status == SimulationStatus.RUNNING

        # Wait briefly, then pause.
        time.sleep(0.25)
        paused = engine.pause()
        assert paused.status == SimulationStatus.PAUSED
        served_at_pause = paused.statistics.cars_served

        time.sleep(0.35)
        still_paused = engine.get_state_snapshot()
        assert still_paused.status == SimulationStatus.PAUSED
        assert still_paused.statistics.cars_served <= served_at_pause + 1

        resumed = engine.resume()
        assert resumed.status == SimulationStatus.RUNNING

        # Now reset mid-flight and ensure zero stale active threads or queued cars remain.
        reset_snap = engine.reset()
        assert reset_snap.status == SimulationStatus.IDLE
        assert reset_snap.statistics.total_cars == 0
        assert reset_snap.statistics.cars_served == 0
        assert reset_snap.statistics.cars_waiting == 0
        assert reset_snap.statistics.threads.active_threads == 0
        assert reset_snap.mutex.locked is False

        # Verify adding new car starts cleanly from CAR-0001 with new epoch.
        new_car = engine.add_car(Direction.SOUTH)
        assert new_car.car_id == "CAR-0001"
    finally:
        engine.reset()


def test_fault_recovery_through_simulation_engine():
    engine.reset()
    try:
        engine.set_speed(4.0)
        engine.add_car(Direction.NORTH, simulate_error=True)
        healthy_car = engine.add_car(Direction.SOUTH, simulate_error=False)
        engine.start()

        deadline = time.monotonic() + 8.0
        while time.monotonic() < deadline:
            snap = engine.get_state_snapshot()
            if snap.statistics.cars_served >= 1 and snap.mutex.exceptions_recovered >= 1:
                break
            time.sleep(0.05)

        snap = engine.get_state_snapshot()
        assert snap.mutex.exceptions_recovered == 1
        assert snap.mutex.locked is False
        assert snap.statistics.cars_served == 1
        completed_ids = {c.car_id for c in snap.recent_completed_cars}
        assert healthy_car.car_id in completed_ids
    finally:
        engine.reset()


def test_rest_api_and_websocket_integration():
    with TestClient(app) as client:
        client.post("/api/simulation/reset")
        assert client.get("/health").json() == {"status": "ok"}

        client.post("/api/simulation/speed", json={"speed": 4.0})
        car_resp = client.post("/api/cars", json={"direction": "EAST"})
        assert car_resp.status_code == 200
        car_data = car_resp.json()
        assert car_data["car_id"] == "CAR-0001"
        assert car_data["direction"] == "EAST"

        with client.websocket_connect("/ws/simulation") as ws:
            initial = ws.receive_json()
            assert initial["type"] == EventType.STATE_SNAPSHOT.value
            assert initial["data"]["snapshot"]["statistics"]["total_cars"] == 1

            start_resp = client.post("/api/simulation/start")
            assert start_resp.status_code == 200
            assert start_resp.json()["status"] == "RUNNING"

            received_types: list[str] = []
            received_seqs: list[int] = []
            deadline = time.monotonic() + 6.0
            while time.monotonic() < deadline:
                msg = ws.receive_json()
                received_types.append(msg["type"])
                if msg["seq"] > 0:
                    received_seqs.append(msg["seq"])
                if msg["type"] == EventType.CAR_COMPLETED.value:
                    break

            assert EventType.LOCK_ACQUIRED.value in received_types
            assert EventType.CRITICAL_SECTION_ENTERED.value in received_types
            assert EventType.LOCK_RELEASED.value in received_types
            assert EventType.CAR_COMPLETED.value in received_types
            # Verify strict event ordering.
            assert received_seqs == sorted(received_seqs)

        race_resp = client.post(
            "/api/race-demo",
            json={"num_threads": 8, "increments_per_thread": 50, "mode": "compare"},
        )
        assert race_resp.status_code == 200
        results = race_resp.json()["results"]
        assert len(results) == 2
        assert results[0]["synchronized"] is False
        assert results[1]["synchronized"] is True
        assert results[1]["actual_value"] == 400

        client.post("/api/simulation/reset")


def test_all_18_event_types_and_auto_traffic():
    with TestClient(app) as client:
        client.post("/api/simulation/reset")
        client.post("/api/simulation/speed", json={"speed": 4.0})

        with client.websocket_connect("/ws/simulation") as ws:
            initial = ws.receive_json()
            assert initial["type"] == EventType.STATE_SNAPSHOT.value

            # Trigger manual car + fault car + auto traffic + pause + resume + reset
            client.post("/api/cars", json={"direction": "NORTH", "simulate_error": False})
            client.post("/api/cars", json={"direction": "SOUTH", "simulate_error": True})
            client.post("/api/simulation/auto-traffic", json={"enabled": True, "interval_ms": 350})
            client.post("/api/simulation/start")

            seen_types: set[str] = set()
            deadline = time.monotonic() + 8.0
            paused_once = False
            resumed_once = False
            reset_once = False

            while time.monotonic() < deadline:
                msg = ws.receive_json()
                seen_types.add(msg["type"])

                if not paused_once and EventType.CAR_COMPLETED.value in seen_types:
                    paused_once = True
                    client.post("/api/simulation/pause")
                elif paused_once and not resumed_once and EventType.SIMULATION_PAUSED.value in seen_types:
                    resumed_once = True
                    client.post("/api/simulation/resume")
                elif resumed_once and not reset_once and EventType.SIMULATION_ERROR.value in seen_types:
                    reset_once = True
                    client.post("/api/simulation/auto-traffic", json={"enabled": False})
                    client.post("/api/simulation/reset")
                elif reset_once and EventType.SIMULATION_RESET.value in seen_types:
                    break

            expected_events = {
                EventType.CAR_ARRIVED.value,
                EventType.CAR_WAITING.value,
                EventType.QUEUE_UPDATED.value,
                EventType.THREAD_STARTED.value,
                EventType.THREAD_WAITING.value,
                EventType.LOCK_ACQUIRED.value,
                EventType.CRITICAL_SECTION_ENTERED.value,
                EventType.CRITICAL_SECTION_EXITED.value,
                EventType.LOCK_RELEASED.value,
                EventType.CAR_CROSSED.value,
                EventType.CAR_COMPLETED.value,
                EventType.SIGNAL_CHANGED.value,
                EventType.SCHEDULER_DECISION.value,
                EventType.STATISTICS_UPDATED.value,
                EventType.SIMULATION_PAUSED.value,
                EventType.SIMULATION_RESUMED.value,
                EventType.SIMULATION_RESET.value,
                EventType.SIMULATION_ERROR.value,
            }
            missing = expected_events - seen_types
            assert not missing, f"Missing expected WebSocket events: {missing}"

