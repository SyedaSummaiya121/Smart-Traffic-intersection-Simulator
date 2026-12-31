"""
Application configuration for the Smart Traffic Intersection Synchronization Simulator.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class SimulationConfig:
    """Default timing and concurrency configuration values."""

    # Base time (seconds) a car spends inside the critical section at 1.0x speed.
    base_crossing_duration_s: float = 1.4
    # Base yellow signal transition duration (seconds) at 1.0x speed when switching directions.
    base_yellow_duration_s: float = 0.35
    # Default auto-traffic generation interval in milliseconds.
    default_auto_interval_ms: int = 1200
    # Allowed speed multiplier range.
    min_speed: float = 0.25
    max_speed: float = 4.0
    default_speed: float = 1.0
    # Maximum events retained in memory for reconnecting WebSocket clients.
    event_history_size: int = 250
    # Maximum timeline data points retained for analytics charts.
    timeline_history_size: int = 120
    # Worker polling slice (seconds) so pause/reset/cancel remain responsive without busy spinning.
    worker_poll_interval_s: float = 0.03
    # CORS origins for local Vite dev server.
    cors_origins: tuple[str, ...] = (
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    )


DEFAULT_CONFIG = SimulationConfig()
