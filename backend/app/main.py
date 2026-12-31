"""
FastAPI Application Entrypoint for the Smart Traffic Intersection Synchronization Simulator.
Provides REST API controls, educational race-condition demonstration endpoints,
and a real-time WebSocket stream backed by a thread-safe Producer-Consumer queue.
"""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from .config import DEFAULT_CONFIG
from .models import (
    AddCarRequest,
    AutoTrafficRequest,
    CarSnapshot,
    RaceDemoRequest,
    RaceDemoResponse,
    SimulationStateSnapshot,
    SpeedRequest,
    StatisticsSnapshot,
)
from .simulation_engine import SimulationEngine
from .synchronization import run_race_condition_demo
from .websocket_manager import WebSocketManager

ws_manager = WebSocketManager()
engine = SimulationEngine(ws_manager=ws_manager)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await ws_manager.start_dispatcher()
    try:
        yield
    finally:
        engine.shutdown()
        await ws_manager.stop_dispatcher()


app = FastAPI(
    title="Smart Traffic Intersection Synchronization Simulator API",
    version="1.0.0",
    description=(
        "Operating Systems Process Synchronization simulator powered by real "
        "Python threads, threading.Lock mutual exclusion, FIFO queue.Queue, "
        "Round-Robin directional scheduling, and WebSocket event streaming."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(DEFAULT_CONFIG.cors_origins),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/state", response_model=SimulationStateSnapshot)
def get_state() -> SimulationStateSnapshot:
    return engine.get_state_snapshot()


@app.post("/api/simulation/start", response_model=SimulationStateSnapshot)
def start_simulation() -> SimulationStateSnapshot:
    return engine.start()


@app.post("/api/simulation/pause", response_model=SimulationStateSnapshot)
def pause_simulation() -> SimulationStateSnapshot:
    return engine.pause()


@app.post("/api/simulation/resume", response_model=SimulationStateSnapshot)
def resume_simulation() -> SimulationStateSnapshot:
    return engine.resume()


@app.post("/api/simulation/reset", response_model=SimulationStateSnapshot)
def reset_simulation() -> SimulationStateSnapshot:
    return engine.reset()


@app.post("/api/cars", response_model=CarSnapshot)
def add_car(request: AddCarRequest | None = None) -> CarSnapshot:
    req = request or AddCarRequest()
    return engine.add_car(direction=req.direction, simulate_error=req.simulate_error)


@app.post("/api/simulation/auto-traffic", response_model=SimulationStateSnapshot)
def configure_auto_traffic(request: AutoTrafficRequest) -> SimulationStateSnapshot:
    return engine.configure_auto_traffic(
        enabled=request.enabled,
        interval_ms=request.interval_ms,
    )


@app.post("/api/simulation/speed", response_model=SimulationStateSnapshot)
def change_speed(request: SpeedRequest) -> SimulationStateSnapshot:
    return engine.set_speed(request.speed)


@app.get("/api/statistics", response_model=StatisticsSnapshot)
def get_statistics() -> StatisticsSnapshot:
    return engine.get_statistics_snapshot()


@app.get("/api/events/recent")
def get_recent_events(limit: int = 100):
    return [e.model_dump(mode="json") for e in ws_manager.get_recent_events(limit=limit)]


@app.post("/api/race-demo", response_model=RaceDemoResponse)
def execute_race_condition_demo(request: RaceDemoRequest) -> RaceDemoResponse:
    results = []
    if request.mode in ("unsynchronized", "compare"):
        results.append(
            run_race_condition_demo(
                num_threads=request.num_threads,
                increments_per_thread=request.increments_per_thread,
                synchronized=False,
            )
        )
    if request.mode in ("synchronized", "compare"):
        results.append(
            run_race_condition_demo(
                num_threads=request.num_threads,
                increments_per_thread=request.increments_per_thread,
                synchronized=True,
            )
        )
    return RaceDemoResponse(results=results)


@app.websocket("/ws/simulation")
async def simulation_websocket(websocket: WebSocket) -> None:
    await ws_manager.connect(websocket, engine.get_state_snapshot())
    try:
        while True:
            # Keep connection alive and handle optional ping/refresh messages from client.
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_json({"type": "pong"})
            elif data == "sync":
                await websocket.send_json(
                    {
                        "type": "state_snapshot",
                        "data": {
                            "snapshot": engine.get_state_snapshot().model_dump(mode="json")
                        },
                    }
                )
    except WebSocketDisconnect:
        await ws_manager.disconnect(websocket)
    except Exception:
        await ws_manager.disconnect(websocket)
