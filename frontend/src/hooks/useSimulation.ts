import { useCallback, useEffect, useRef, useState } from 'react';
import { simulationApi } from '../services/api';
import { SimulationWebSocketClient } from '../services/websocket';
import type {
  CarSnapshot,
  ConnectionStatus,
  Direction,
  MutexSnapshot,
  QueueSnapshot,
  SignalColor,
  SimulationEvent,
  SimulationStateSnapshot,
  StatisticsSnapshot,
} from '../types/simulation';

const MAX_LOG_EVENTS = 180;

const EMPTY_QUEUES: Record<Direction, QueueSnapshot> = {
  NORTH: { direction: 'NORTH', count: 0, waiting_car_ids: [], total_enqueued: 0, total_dequeued: 0, max_length_observed: 0 },
  SOUTH: { direction: 'SOUTH', count: 0, waiting_car_ids: [], total_enqueued: 0, total_dequeued: 0, max_length_observed: 0 },
  EAST: { direction: 'EAST', count: 0, waiting_car_ids: [], total_enqueued: 0, total_dequeued: 0, max_length_observed: 0 },
  WEST: { direction: 'WEST', count: 0, waiting_car_ids: [], total_enqueued: 0, total_dequeued: 0, max_length_observed: 0 },
};

const INITIAL_STATE: SimulationStateSnapshot = {
  epoch: 1,
  status: 'IDLE',
  auto_traffic: false,
  auto_interval_ms: 1200,
  simulation_speed: 1.0,
  signals: { NORTH: 'RED', SOUTH: 'RED', EAST: 'RED', WEST: 'RED' },
  queues: EMPTY_QUEUES,
  mutex: {
    locked: false,
    holder_car_id: null,
    holder_direction: null,
    holder_thread_id: null,
    critical_section_occupied: false,
    entry_timestamp: null,
    total_acquisitions: 0,
    total_releases: 0,
    exceptions_recovered: 0,
    deadlock_prevention_verified: true,
  },
  scheduler: {
    pointer_direction: 'NORTH',
    active_green_direction: null,
    last_decision_reason: 'Connecting to backend simulation engine...',
    cycles_completed: 0,
  },
  statistics: {
    total_cars: 0,
    cars_served: 0,
    cars_waiting: 0,
    average_waiting_time_ms: 0,
    max_waiting_time_ms: 0,
    cars_served_by_direction: { NORTH: 0, SOUTH: 0, EAST: 0, WEST: 0 },
    average_waiting_time_by_direction_ms: { NORTH: 0, SOUTH: 0, EAST: 0, WEST: 0 },
    queue_lengths: { NORTH: 0, SOUTH: 0, EAST: 0, WEST: 0 },
    threads: {
      active_threads: 0,
      waiting_threads: 0,
      running_threads: 0,
      completed_threads: 0,
      error_threads: 0,
    },
    simulation_clock_seconds: 0,
    timeline: [],
  },
  active_cars: [],
  recent_completed_cars: [],
};

export function useSimulation() {
  const [state, setState] = useState<SimulationStateSnapshot>(INITIAL_STATE);
  const [events, setEvents] = useState<SimulationEvent[]>([]);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Track seen sequence IDs per epoch to guard against duplicate event delivery.
  const seenSeqsRef = useRef<Set<string>>(new Set());
  const wsClientRef = useRef<SimulationWebSocketClient | null>(null);

  const applyEvent = useCallback((event: SimulationEvent) => {
    if (event.type === 'state_snapshot') {
      const snap = event.data?.snapshot as SimulationStateSnapshot | undefined;
      const recent = event.data?.recent_events as SimulationEvent[] | undefined;
      if (snap) {
        setState(snap);
      }
      if (recent) {
        seenSeqsRef.current.clear();
        recent.forEach((e) => seenSeqsRef.current.add(`${e.epoch}:${e.seq}`));
        setEvents([...recent].reverse().slice(0, MAX_LOG_EVENTS));
      }
      return;
    }

    const key = `${event.epoch}:${event.seq}`;
    if (event.seq > 0 && seenSeqsRef.current.has(key)) {
      return;
    }
    if (event.seq > 0) {
      seenSeqsRef.current.add(key);
    }

    setState((prev) => {
      if (event.epoch < prev.epoch) {
        return prev;
      }

      if (event.type === 'simulation_reset') {
        seenSeqsRef.current.clear();
        seenSeqsRef.current.add(key);
        const resetSnap = event.data?.snapshot as SimulationStateSnapshot | undefined;
        return resetSnap ?? prev;
      }

      const next: SimulationStateSnapshot = { ...prev, epoch: event.epoch };

      switch (event.type) {
        case 'simulation_paused':
          next.status = 'PAUSED';
          break;
        case 'simulation_resumed':
          next.status = 'RUNNING';
          break;
        case 'signal_changed': {
          const signals = event.data?.signals as Record<Direction, SignalColor> | undefined;
          if (signals) {
            next.signals = signals;
            const greenDir = (Object.keys(signals) as Direction[]).find((d) => signals[d] === 'GREEN') ?? null;
            next.scheduler = { ...next.scheduler, active_green_direction: greenDir };
          }
          break;
        }
        case 'queue_updated': {
          const queues = event.data?.queues as Record<Direction, QueueSnapshot> | undefined;
          if (queues) {
            next.queues = queues;
          }
          break;
        }
        case 'scheduler_decision': {
          const selectedDir = event.data?.selected_direction as Direction | undefined;
          next.scheduler = {
            ...next.scheduler,
            pointer_direction: selectedDir ?? next.scheduler.pointer_direction,
            last_decision_reason: event.message,
          };
          break;
        }
        case 'lock_acquired':
        case 'lock_released': {
          const mutex = event.data?.mutex as MutexSnapshot | undefined;
          if (mutex) next.mutex = mutex;
          break;
        }
        case 'critical_section_entered': {
          const mutex = event.data?.mutex as MutexSnapshot | undefined;
          const car = event.data?.car as CarSnapshot | undefined;
          if (mutex) next.mutex = mutex;
          if (car) {
            next.active_cars = [
              ...next.active_cars.filter((c) => c.car_id !== car.car_id),
              car,
            ];
          }
          break;
        }
        case 'critical_section_exited': {
          const car = event.data?.car as CarSnapshot | undefined;
          next.mutex = {
            ...next.mutex,
            critical_section_occupied: false,
          };
          if (car) {
            next.active_cars = next.active_cars.map((c) =>
              c.car_id === car.car_id ? car : c
            );
          }
          break;
        }
        case 'car_arrived':
        case 'car_waiting': {
          const car = event.data?.car as CarSnapshot | undefined;
          if (car) {
            next.active_cars = [
              ...next.active_cars.filter((c) => c.car_id !== car.car_id),
              car,
            ];
          }
          break;
        }
        case 'car_crossed': {
          const car = event.data?.car as CarSnapshot | undefined;
          if (car) {
            next.active_cars = next.active_cars.map((c) =>
              c.car_id === car.car_id ? car : c
            );
          }
          break;
        }
        case 'car_completed': {
          const car = event.data?.car as CarSnapshot | undefined;
          if (car) {
            next.active_cars = next.active_cars.filter((c) => c.car_id !== car.car_id);
            next.recent_completed_cars = [
              ...next.recent_completed_cars.slice(-24),
              car,
            ];
          }
          break;
        }
        case 'simulation_error': {
          if (event.car_id) {
            next.active_cars = next.active_cars.filter((c) => c.car_id !== event.car_id);
          }
          break;
        }
        case 'statistics_updated': {
          const stats = event.data?.statistics as StatisticsSnapshot | undefined;
          if (stats) next.statistics = stats;
          break;
        }
        default:
          break;
      }

      return next;
    });

    if (event.type === 'simulation_reset') {
      setEvents([event]);
    } else if (event.type !== 'statistics_updated') {
      // Keep noisy periodic stats updates out of the human-readable event log, while updating KPIs!
      setEvents((prev) => [event, ...prev].slice(0, MAX_LOG_EVENTS));
    }
  }, []);

  useEffect(() => {
    const client = new SimulationWebSocketClient();
    wsClientRef.current = client;

    const unsubEvent = client.onEvent(applyEvent);
    const unsubStatus = client.onStatus(setConnectionStatus);
    client.connect();

    // Fetch initial REST snapshot in case WS is still warming up.
    simulationApi
      .getState()
      .then((snap) => setState(snap))
      .catch(() => {
        // WS reconnect handles offline recovery.
      });

    return () => {
      unsubEvent();
      unsubStatus();
      client.disconnect();
    };
  }, [applyEvent]);

  // Smooth live clock interpolation while RUNNING (synced with backend statistics every event).
  useEffect(() => {
    if (state.status !== 'RUNNING') return;
    const timer = window.setInterval(() => {
      setState((prev) =>
        prev.status === 'RUNNING'
          ? {
              ...prev,
              statistics: {
                ...prev.statistics,
                simulation_clock_seconds: Number(
                  (prev.statistics.simulation_clock_seconds + 0.1).toFixed(1)
                ),
              },
            }
          : prev
      );
    }, 100);
    return () => window.clearInterval(timer);
  }, [state.status]);

  const runAction = useCallback(async (label: string, fn: () => Promise<unknown>) => {
    setBusyAction(label);
    setActionError(null);
    try {
      const result = await fn();
      if (result && typeof result === 'object' && 'epoch' in result) {
        setState(result as SimulationStateSnapshot);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyAction(null);
    }
  }, []);

  return {
    state,
    events,
    connectionStatus,
    actionError,
    busyAction,
    actions: {
      start: () => runAction('start', simulationApi.start),
      pause: () => runAction('pause', simulationApi.pause),
      resume: () => runAction('resume', simulationApi.resume),
      reset: () => runAction('reset', simulationApi.reset),
      addCar: (direction?: Direction, simulateError = false) =>
        runAction(`add-${direction ?? 'random'}`, () =>
          simulationApi.addCar(direction, simulateError)
        ),
      toggleAutoTraffic: (enabled: boolean, intervalMs?: number) =>
        runAction('auto-traffic', () =>
          simulationApi.configureAutoTraffic(enabled, intervalMs)
        ),
      setSpeed: (speed: number) =>
        runAction('speed', () => simulationApi.setSpeed(speed)),
    },
  };
}
