# Operating Systems Concepts Explained

This document maps each core Operating Systems synchronization concept from the project proposal to its concrete implementation in the codebase.

## 1. Process vs. Thread
- **Theory**: A *process* is an isolated OS execution environment with its own virtual address space, whereas *threads* share memory inside the same process and execute concurrently.
- **Implementation**: The FastAPI/Uvicorn backend runs as one Python process. Each vehicle spawns a real `CarWorker(threading.Thread)` inside `backend/app/car.py`, sharing queues, statistics, and the intersection mutex.

## 2. Critical Section
- **Theory**: A shared resource or code block where concurrent threads must not execute conflicting operations simultaneously.
- **Implementation**: The central four-way intersection box is the shared critical section. `CarWorker._cross_intersection()` enters `SynchronizationManager.critical_section(...)`, recording exact `entry_time` and `exit_time` timestamps.

## 3. Mutual Exclusion & Mutex (`threading.Lock`)
- **Theory**: Ensures at most one thread occupies the critical section at a time.
- **Implementation**: `SynchronizationManager` (`backend/app/synchronization.py`) wraps an actual `threading.Lock` (`_intersection_lock`). Every acquisition and release emits `lock_acquired` and `lock_released` events with the Python Thread ID (`threading.get_ident()`).

## 4. Queue Management (4 Independent FIFO Queues)
- **Theory**: Threads waiting for a shared resource wait in ordered First-In, First-Out (FIFO) queues.
- **Implementation**: `QueueManager` (`backend/app/queue_manager.py`) creates four independent `DirectionalQueue` instances (`NORTH`, `SOUTH`, `EAST`, `WEST`) backed by Python's thread-safe `queue.Queue`.

## 5. Round-Robin Scheduling & Starvation Prevention
- **Theory**: *Starvation* occurs when continuous high load in one direction prevents other directions from ever acquiring the resource. Round-Robin scheduling rotates turns fairly across ready queues.
- **Implementation**: `TrafficController` (`backend/app/traffic_controller.py`) maintains a cyclic pointer across `NORTH -> SOUTH -> EAST -> WEST`, skips empty queues immediately, and dequeues one head car per turn. `StatisticsManager` tracks both average and maximum waiting times to prove bounded waiting.

## 6. Deadlock Prevention
- **Theory**: Deadlock requires four Coffman conditions: *Mutual Exclusion*, *Hold and Wait*, *No Preemption*, and *Circular Wait*. Breaking at least one eliminates deadlock.
- **Implementation**:
  - **No Circular Wait / Hold-and-Wait**: There is only **one** shared intersection lock (`_intersection_lock`). Waiting cars never hold any lock while blocked on `authorization_event`.
  - **Safe Exception Recovery**: `try / finally` inside `SynchronizationManager.critical_section(...)` guarantees lock release even if a worker throws an exception (demonstrable live via the **"Test Fault & Safe Lock Release"** button).
  - **Safe Pause & Reset**: Workers sleep in small interruptible intervals (`30 ms`), preventing `pause()` or `reset()` from deadlocking.

## 7. Race Condition (Controlled Educational Comparison)
- **Theory**: A *race condition* occurs when multiple threads perform non-atomic read-modify-write sequences on shared memory without synchronization, causing lost updates.
- **Implementation**: The normal traffic simulation is always lock-protected. Additionally, `run_race_condition_demo()` in `backend/app/synchronization.py` (accessible via the **OS Concepts & Race Demo** tab) runs real Python threads incrementing a shared counter *without* a lock (producing lost updates) versus *with* a `threading.Lock` (producing 100% accurate results).

## 8. Producer-Consumer Communication
- **Theory**: Producer threads generate data safely into a synchronized bounded/thread-safe buffer, while a consumer reads from it asynchronously without corrupting shared state.
- **Implementation**: Worker threads and the controller produce `SimulationEvent` objects into `WebSocketManager._event_queue` (`queue.Queue`), and an async consumer task on FastAPI's event loop broadcasts them in strict sequence order (`seq`) to connected WebSocket clients.
