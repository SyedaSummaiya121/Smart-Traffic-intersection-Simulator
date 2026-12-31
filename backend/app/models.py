"""
Typed data models and schemas for the Smart Traffic Intersection Synchronization Simulator.
Defines directions, car states, traffic signals, WebSocket event schemas, and REST payloads.
"""

from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class Direction(str, Enum):
    NORTH = "NORTH"
    SOUTH = "SOUTH"
    EAST = "EAST"
    WEST = "WEST"


DIRECTIONS_ORDER: List[Direction] = [
    Direction.NORTH,
    Direction.SOUTH,
    Direction.EAST,
    Direction.WEST,
]


class CarState(str, Enum):
    ARRIVED = "ARRIVED"
    WAITING = "WAITING"
    AUTHORIZED = "AUTHORIZED"
    CROSSING = "CROSSING"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"
    ERROR = "ERROR"


class SignalColor(str, Enum):
    RED = "RED"
    YELLOW = "YELLOW"
    GREEN = "GREEN"


class SimulationStatus(str, Enum):
    IDLE = "IDLE"
    RUNNING = "RUNNING"
    PAUSED = "PAUSED"


class EventType(str, Enum):
    CAR_ARRIVED = "car_arrived"
    CAR_WAITING = "car_waiting"
    QUEUE_UPDATED = "queue_updated"
    THREAD_STARTED = "thread_started"
    THREAD_WAITING = "thread_waiting"
    LOCK_ACQUIRED = "lock_acquired"
    CRITICAL_SECTION_ENTERED = "critical_section_entered"
    CRITICAL_SECTION_EXITED = "critical_section_exited"
    LOCK_RELEASED = "lock_released"
    CAR_CROSSED = "car_crossed"
    CAR_COMPLETED = "car_completed"
    SIGNAL_CHANGED = "signal_changed"
    SCHEDULER_DECISION = "scheduler_decision"
    STATISTICS_UPDATED = "statistics_updated"
    SIMULATION_PAUSED = "simulation_paused"
    SIMULATION_RESUMED = "simulation_resumed"
    SIMULATION_RESET = "simulation_reset"
    SIMULATION_ERROR = "simulation_error"
    STATE_SNAPSHOT = "state_snapshot"


class CarSnapshot(BaseModel):
    car_id: str
    direction: Direction
    state: CarState
    thread_id: Optional[int] = None
    thread_name: Optional[str] = None
    color: str
    arrival_time: float
    wait_start_time: Optional[float] = None
    authorized_time: Optional[float] = None
    entry_time: Optional[float] = None
    exit_time: Optional[float] = None
    completion_time: Optional[float] = None
    waiting_duration_ms: float = 0.0
    crossing_progress: float = 0.0
    error_message: Optional[str] = None


class QueueSnapshot(BaseModel):
    direction: Direction
    count: int
    waiting_car_ids: List[str]
    total_enqueued: int
    total_dequeued: int
    max_length_observed: int


class MutexSnapshot(BaseModel):
    locked: bool
    holder_car_id: Optional[str] = None
    holder_direction: Optional[Direction] = None
    holder_thread_id: Optional[int] = None
    critical_section_occupied: bool = False
    entry_timestamp: Optional[str] = None
    total_acquisitions: int = 0
    total_releases: int = 0
    exceptions_recovered: int = 0
    deadlock_prevention_verified: bool = True


class ThreadSummary(BaseModel):
    active_threads: int = 0
    waiting_threads: int = 0
    running_threads: int = 0
    completed_threads: int = 0
    error_threads: int = 0


class TimelinePoint(BaseModel):
    timestamp: str
    elapsed_s: float
    cars_served: int
    cars_waiting: int
    avg_wait_ms: float
    active_threads: int


class StatisticsSnapshot(BaseModel):
    total_cars: int = 0
    cars_served: int = 0
    cars_waiting: int = 0
    average_waiting_time_ms: float = 0.0
    max_waiting_time_ms: float = 0.0
    cars_served_by_direction: Dict[str, int] = Field(
        default_factory=lambda: {d.value: 0 for d in DIRECTIONS_ORDER}
    )
    average_waiting_time_by_direction_ms: Dict[str, float] = Field(
        default_factory=lambda: {d.value: 0.0 for d in DIRECTIONS_ORDER}
    )
    queue_lengths: Dict[str, int] = Field(
        default_factory=lambda: {d.value: 0 for d in DIRECTIONS_ORDER}
    )
    threads: ThreadSummary = Field(default_factory=ThreadSummary)
    simulation_clock_seconds: float = 0.0
    timeline: List[TimelinePoint] = Field(default_factory=list)


class SchedulerSnapshot(BaseModel):
    pointer_direction: Direction = Direction.NORTH
    active_green_direction: Optional[Direction] = None
    last_decision_reason: str = "Scheduler idle; waiting for start."
    cycles_completed: int = 0


class SimulationStateSnapshot(BaseModel):
    epoch: int
    status: SimulationStatus
    auto_traffic: bool
    auto_interval_ms: int
    simulation_speed: float
    signals: Dict[str, SignalColor]
    queues: Dict[str, QueueSnapshot]
    mutex: MutexSnapshot
    scheduler: SchedulerSnapshot
    statistics: StatisticsSnapshot
    active_cars: List[CarSnapshot]
    recent_completed_cars: List[CarSnapshot]


class SimulationEvent(BaseModel):
    seq: int
    epoch: int
    timestamp: str = Field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )
    type: EventType
    car_id: Optional[str] = None
    direction: Optional[Direction] = None
    message: str
    data: Dict[str, Any] = Field(default_factory=dict)


class AddCarRequest(BaseModel):
    direction: Optional[Direction] = None
    simulate_error: bool = False


class AutoTrafficRequest(BaseModel):
    enabled: bool
    interval_ms: Optional[int] = Field(default=None, ge=300, le=10000)


class SpeedRequest(BaseModel):
    speed: float = Field(ge=0.25, le=4.0)


class RaceDemoRequest(BaseModel):
    num_threads: int = Field(default=10, ge=2, le=50)
    increments_per_thread: int = Field(default=100, ge=10, le=2000)
    mode: str = Field(default="compare", pattern="^(unsynchronized|synchronized|compare)$")


class RaceDemoSingleResult(BaseModel):
    mode: str
    synchronized: bool
    num_threads: int
    increments_per_thread: int
    expected_value: int
    actual_value: int
    lost_updates: int
    duration_ms: float
    explanation: str


class RaceDemoResponse(BaseModel):
    results: List[RaceDemoSingleResult]
