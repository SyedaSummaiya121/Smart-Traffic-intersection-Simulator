"""
Producer-Consumer Event Pipeline & WebSocket Manager.

Producers (CarWorker threads, TrafficController thread, AutoTraffic thread)
enqueue `SimulationEvent` objects into a thread-safe `queue.Queue`.
The async consumer loop running on FastAPI's event loop reads events in strict
sequence order and broadcasts them to all connected WebSocket clients.
"""

from __future__ import annotations

import asyncio
import queue
import threading
from collections import deque
from typing import Deque, List, Optional, Set

from fastapi import WebSocket

from .config import DEFAULT_CONFIG
from .models import EventType, SimulationEvent, SimulationStateSnapshot


class WebSocketManager:
    """Thread-safe event queue + async WebSocket broadcaster."""

    def __init__(self, history_size: int = DEFAULT_CONFIG.event_history_size) -> None:
        self._event_queue: queue.Queue[SimulationEvent] = queue.Queue()
        self._history_lock = threading.Lock()
        self._history: Deque[SimulationEvent] = deque(maxlen=history_size)
        self._connections: Set[WebSocket] = set()
        self._connections_lock = asyncio.Lock()
        self._dispatcher_task: Optional[asyncio.Task[None]] = None
        self._stop_event: Optional[asyncio.Event] = None

    def publish_event(self, event: SimulationEvent) -> None:
        """
        Producer entry point (called from any Python thread).
        Stores the event in history and pushes it onto the thread-safe queue.
        """
        with self._history_lock:
            self._history.append(event)
        self._event_queue.put(event)

    def get_recent_events(self, limit: int = 100) -> List[SimulationEvent]:
        with self._history_lock:
            items = list(self._history)
        if limit <= 0:
            return []
        return items[-limit:]

    def clear_history(self) -> None:
        with self._history_lock:
            self._history.clear()

    def drain_pending_queue(self) -> List[SimulationEvent]:
        """Synchronously drain pending queued events (useful in unit tests)."""
        drained: List[SimulationEvent] = []
        while not self._event_queue.empty():
            try:
                drained.append(self._event_queue.get_nowait())
            except queue.Empty:
                break
        return drained

    async def start_dispatcher(self) -> None:
        """Start the async consumer task on the running asyncio event loop."""
        if self._dispatcher_task is not None and not self._dispatcher_task.done():
            return
        self._stop_event = asyncio.Event()
        self._dispatcher_task = asyncio.create_task(self._consume_and_broadcast())

    async def stop_dispatcher(self) -> None:
        """Gracefully stop the async consumer task and close all WebSockets."""
        if self._stop_event is not None:
            self._stop_event.set()
        if self._dispatcher_task is not None:
            try:
                await asyncio.wait_for(self._dispatcher_task, timeout=2.0)
            except asyncio.TimeoutError:
                self._dispatcher_task.cancel()
            self._dispatcher_task = None

        async with self._connections_lock:
            clients = list(self._connections)
            self._connections.clear()

        for ws in clients:
            try:
                await ws.close(code=1001, reason="Server shutting down")
            except Exception:
                pass

    async def connect(
        self,
        websocket: WebSocket,
        initial_snapshot: SimulationStateSnapshot,
    ) -> None:
        """Accept a WebSocket client and immediately deliver current state + recent history."""
        await websocket.accept()
        async with self._connections_lock:
            self._connections.add(websocket)

        snapshot_event = SimulationEvent(
            seq=0,
            epoch=initial_snapshot.epoch,
            type=EventType.STATE_SNAPSHOT,
            message="Synchronized full state snapshot on connection.",
            data={
                "snapshot": initial_snapshot.model_dump(mode="json"),
                "recent_events": [e.model_dump(mode="json") for e in self.get_recent_events(80)],
            },
        )
        await websocket.send_json(snapshot_event.model_dump(mode="json"))

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._connections_lock:
            self._connections.discard(websocket)

    async def client_count(self) -> int:
        async with self._connections_lock:
            return len(self._connections)

    async def _consume_and_broadcast(self) -> None:
        """Consumer loop draining the thread-safe event queue in FIFO order."""
        assert self._stop_event is not None
        while not self._stop_event.is_set():
            batch: List[SimulationEvent] = []
            while len(batch) < 25:
                try:
                    batch.append(self._event_queue.get_nowait())
                except queue.Empty:
                    break

            if not batch:
                await asyncio.sleep(0.02)
                continue

            for event in batch:
                await self._broadcast_event(event)

    async def _broadcast_event(self, event: SimulationEvent) -> None:
        async with self._connections_lock:
            clients = list(self._connections)

        if not clients:
            return

        payload = event.model_dump(mode="json")
        dead_clients: List[WebSocket] = []

        for ws in clients:
            try:
                await ws.send_json(payload)
            except Exception:
                dead_clients.append(ws)

        if dead_clients:
            async with self._connections_lock:
                for ws in dead_clients:
                    self._connections.discard(ws)
