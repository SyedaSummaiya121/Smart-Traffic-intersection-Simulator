# REST & WebSocket API Documentation

Base URL (local development): `http://127.0.0.1:8000`  
WebSocket URL: `ws://127.0.0.1:8000/ws/simulation`

---

## 1. REST Endpoints

| Method | Endpoint | Description | Request Body |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Health check | — |
| `GET` | `/api/state` | Full simulation snapshot (signals, queues, mutex, scheduler, stats, cars) | — |
| `POST` | `/api/simulation/start` | Start simulation & TrafficController thread | — |
| `POST` | `/api/simulation/pause` | Pause simulation safely without releasing/corrupting locks | — |
| `POST` | `/api/simulation/resume` | Resume paused simulation | — |
| `POST` | `/api/simulation/reset` | Cancel & join all threads, reset queues, counters, and epoch | — |
| `POST` | `/api/cars` | Spawn a new car thread in a direction | `{"direction": "NORTH" \| null, "simulate_error": false}` |
| `POST` | `/api/simulation/auto-traffic` | Enable/disable automatic traffic generator & interval | `{"enabled": true, "interval_ms": 1200}` |
| `POST` | `/api/simulation/speed` | Adjust simulation speed multiplier (`0.25` to `4.0`) | `{"speed": 1.5}` |
| `GET` | `/api/statistics` | Get latest statistics & timeline snapshot | — |
| `GET` | `/api/events/recent` | Fetch recent historical events (`?limit=100`) | — |
| `POST` | `/api/race-demo` | Run controlled synchronized vs unsynchronized thread race demo | `{"num_threads": 10, "increments_per_thread": 100, "mode": "compare"}` |

---

## 2. WebSocket Event Schema (`/ws/simulation`)

Upon connection, the server sends a `state_snapshot` message containing the full current `SimulationStateSnapshot` and recent event history. Thereafter, every simulation event is delivered as JSON:

```json
{
  "seq": 14,
  "epoch": 1,
  "timestamp": "2026-12-11T13:05:00.123456+00:00",
  "type": "lock_acquired",
  "car_id": "CAR-0001",
  "direction": "NORTH",
  "message": "CAR-0001 (TID 14892) acquired intersection mutex lock.",
  "data": {
    "thread_id": 14892,
    "mutex": { "locked": true, "holder_car_id": "CAR-0001" }
  }
}
```

### Supported Event Types
1. `car_arrived`
2. `car_waiting`
3. `queue_updated`
4. `thread_started`
5. `thread_waiting`
6. `lock_acquired`
7. `critical_section_entered`
8. `critical_section_exited`
9. `lock_released`
10. `car_crossed`
11. `car_completed`
12. `signal_changed`
13. `scheduler_decision`
14. `statistics_updated`
15. `simulation_paused`
16. `simulation_resumed`
17. `simulation_reset`
18. `simulation_error`
19. `state_snapshot` (sent on initial WebSocket connection or `"sync"` request)
