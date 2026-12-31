export type Direction = 'NORTH' | 'SOUTH' | 'EAST' | 'WEST';

export const DIRECTIONS_ORDER: Direction[] = ['NORTH', 'SOUTH', 'EAST', 'WEST'];

export type CarState =
  | 'ARRIVED'
  | 'WAITING'
  | 'AUTHORIZED'
  | 'CROSSING'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'ERROR';

export type SignalColor = 'RED' | 'YELLOW' | 'GREEN';

export type SimulationStatus = 'IDLE' | 'RUNNING' | 'PAUSED';

export type EventType =
  | 'car_arrived'
  | 'car_waiting'
  | 'queue_updated'
  | 'thread_started'
  | 'thread_waiting'
  | 'lock_acquired'
  | 'critical_section_entered'
  | 'critical_section_exited'
  | 'lock_released'
  | 'car_crossed'
  | 'car_completed'
  | 'signal_changed'
  | 'scheduler_decision'
  | 'statistics_updated'
  | 'simulation_paused'
  | 'simulation_resumed'
  | 'simulation_reset'
  | 'simulation_error'
  | 'state_snapshot';

export interface CarSnapshot {
  car_id: string;
  direction: Direction;
  state: CarState;
  thread_id: number | null;
  thread_name: string | null;
  color: string;
  arrival_time: number;
  wait_start_time: number | null;
  authorized_time: number | null;
  entry_time: number | null;
  exit_time: number | null;
  completion_time: number | null;
  waiting_duration_ms: number;
  crossing_progress: number;
  error_message: string | null;
}

export interface QueueSnapshot {
  direction: Direction;
  count: number;
  waiting_car_ids: string[];
  total_enqueued: number;
  total_dequeued: number;
  max_length_observed: number;
}

export interface MutexSnapshot {
  locked: boolean;
  holder_car_id: string | null;
  holder_direction: Direction | null;
  holder_thread_id: number | null;
  critical_section_occupied: boolean;
  entry_timestamp: string | null;
  total_acquisitions: number;
  total_releases: number;
  exceptions_recovered: number;
  deadlock_prevention_verified: boolean;
}

export interface ThreadSummary {
  active_threads: number;
  waiting_threads: number;
  running_threads: number;
  completed_threads: number;
  error_threads: number;
}

export interface TimelinePoint {
  timestamp: string;
  elapsed_s: number;
  cars_served: number;
  cars_waiting: number;
  avg_wait_ms: number;
  active_threads: number;
}

export interface StatisticsSnapshot {
  total_cars: number;
  cars_served: number;
  cars_waiting: number;
  average_waiting_time_ms: number;
  max_waiting_time_ms: number;
  cars_served_by_direction: Record<Direction, number>;
  average_waiting_time_by_direction_ms: Record<Direction, number>;
  queue_lengths: Record<Direction, number>;
  threads: ThreadSummary;
  simulation_clock_seconds: number;
  timeline: TimelinePoint[];
}

export interface SchedulerSnapshot {
  pointer_direction: Direction;
  active_green_direction: Direction | null;
  last_decision_reason: string;
  cycles_completed: number;
}

export interface SimulationStateSnapshot {
  epoch: number;
  status: SimulationStatus;
  auto_traffic: boolean;
  auto_interval_ms: number;
  simulation_speed: number;
  signals: Record<Direction, SignalColor>;
  queues: Record<Direction, QueueSnapshot>;
  mutex: MutexSnapshot;
  scheduler: SchedulerSnapshot;
  statistics: StatisticsSnapshot;
  active_cars: CarSnapshot[];
  recent_completed_cars: CarSnapshot[];
}

export interface SimulationEvent {
  seq: number;
  epoch: number;
  timestamp: string;
  type: EventType;
  car_id: string | null;
  direction: Direction | null;
  message: string;
  data: Record<string, unknown>;
}

export interface RaceDemoSingleResult {
  mode: string;
  synchronized: boolean;
  num_threads: number;
  increments_per_thread: number;
  expected_value: number;
  actual_value: number;
  lost_updates: number;
  duration_ms: number;
  explanation: string;
}

export interface RaceDemoResponse {
  results: RaceDemoSingleResult[];
}

export type ConnectionStatus = 'connected' | 'connecting' | 'disconnected';
