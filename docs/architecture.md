# System Architecture

## 1. High-Level Overview

The **Smart Traffic Intersection Synchronization Simulator** uses a client-server architecture that cleanly separates **Operating Systems concurrency execution** (Python backend) from **real-time visualization** (React + TypeScript frontend):

- **Backend (Python 3.12+ / FastAPI / Uvicorn)**: Owns 100% of simulation state, spawns real OS threads (`threading.Thread`) for each vehicle, protects the shared intersection with an actual `threading.Lock`, manages four thread-safe FIFO `queue.Queue` lanes, schedules turns via a dedicated Round-Robin `TrafficController` thread, and streams ordered events through a Producer-Consumer `queue.Queue` to WebSocket clients.
- **Frontend (React / TypeScript / Vite / Tailwind CSS / Framer Motion / Recharts)**: Connects via REST (`/api/*`) for user controls and WebSocket (`/ws/simulation`) for real-time state updates. It never generates fake simulation state or JS-timer concurrency.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          React + TypeScript UI                          │
│  [Controls]  [4-Way SVG Intersection]  [Sync Monitor]  [Event Log]      │
└───────────┬───────────────────────────────────────────────▲─────────────┘
            │ REST POST/GET (/api/*)                        │ WebSocket
            ▼                                               │ (/ws/simulation)
┌───────────────────────────────────────────────────────────┴─────────────┐
│                        FastAPI + Uvicorn Server                         │
│  ┌─────────────────────┐      ┌──────────────────────────────────────┐  │
│  │  SimulationEngine   │      │  WebSocketManager (Async Consumer)   │  │
│  └──────┬──────┬───────┘      └──────────────────▲───────────────────┘  │
│         │      │                                 │                      │
│         │      ▼                                 │ queue.Queue          │
│         │  ┌────────────────────┐                │ (Producer-Consumer)  │
│         │  │ TrafficController  │────────────────┤                      │
│         │  │ (Round-Robin Thread)                │                      │
│         │  └────────┬───────────┘                │                      │
│         │           │ authorization_event        │                      │
│         ▼           ▼                            │                      │
│  ┌─────────────────────────┐    ┌────────────────────────────────────┐  │
│  │ QueueManager (4x FIFO)  │    │ CarWorker Threads (1 per car)      │  │
│  │ North/South/East/West   │───▶│ SynchronizationManager (threading.Lock)
│  └─────────────────────────┘    └────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
```

## 2. Backend Module Breakdown

| Module | File | Responsibility |
| :--- | :--- | :--- |
| API & Lifecycle | `backend/app/main.py` | FastAPI routes, lifespan startup/shutdown, WebSocket endpoint |
| Configuration | `backend/app/config.py` | Timing defaults, speed bounds, CORS origins, buffer sizes |
| Typed Schemas | `backend/app/models.py` | Pydantic models for cars, queues, mutex, stats, 18+ events |
| Vehicle Thread | `backend/app/car.py` | `CarRecord` state & `CarWorker(threading.Thread)` lifecycle |
| FIFO Queues | `backend/app/queue_manager.py` | Four thread-safe `DirectionalQueue` (`queue.Queue`) instances |
| Mutual Exclusion | `backend/app/synchronization.py` | `threading.Lock` critical section guard + race condition demo |
| Fair Scheduler | `backend/app/traffic_controller.py` | Dedicated `TrafficController` Round-Robin thread + signal phases |
| Engine Coordinator | `backend/app/simulation_engine.py` | Epoch fencing, thread registry, start/pause/resume/reset, auto-traffic |
| Event Pipeline | `backend/app/websocket_manager.py` | Thread-safe `queue.Queue` event queue + async WS broadcaster |
| Metrics | `backend/app/statistics_manager.py` | Thread-safe counters, wait times, simulation clock, timeline |

## 3. Thread Ownership & Lock Ordering

To guarantee **zero deadlocks**, the simulator enforces strict lock hierarchy and non-blocking signaling:

1. **`_intersection_lock` (`threading.Lock`)**: Owned exclusively by the single authorized `CarWorker` currently inside the critical section. Waiting cars **never** hold `_intersection_lock` while waiting for permission—they wait on a per-car `threading.Event` (`authorization_event`).
2. **Guaranteed Release**: `_intersection_lock` is acquired and released strictly inside `SynchronizationManager.critical_section(...)` using `try / finally`, guaranteeing release even if a worker thread raises an exception or is cancelled during `reset()`.
3. **Leaf Locks**: `_meta_lock`, `QueueManager._lock`, `StatisticsManager._lock`, `_registry_lock`, `_id_lock`, and `_seq_lock` are short-lived leaf locks. No thread acquires `_intersection_lock` while holding any leaf lock.
4. **Epoch Fencing on Reset**: `SimulationEngine.reset()` cancels active threads, wakes all waiting events, joins worker and controller threads, and increments `epoch` so stale threads can never emit events into a fresh simulation.
