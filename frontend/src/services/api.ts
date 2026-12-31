import type {
  CarSnapshot,
  Direction,
  RaceDemoResponse,
  SimulationStateSnapshot,
  StatisticsSnapshot,
} from '../types/simulation';

const API_BASE = import.meta.env.VITE_API_URL ?? '';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`API ${path} failed (${response.status}): ${text || response.statusText}`);
  }
  return response.json() as Promise<T>;
}

export const simulationApi = {
  getState: (): Promise<SimulationStateSnapshot> => request('/api/state'),

  start: (): Promise<SimulationStateSnapshot> =>
    request('/api/simulation/start', { method: 'POST' }),

  pause: (): Promise<SimulationStateSnapshot> =>
    request('/api/simulation/pause', { method: 'POST' }),

  resume: (): Promise<SimulationStateSnapshot> =>
    request('/api/simulation/resume', { method: 'POST' }),

  reset: (): Promise<SimulationStateSnapshot> =>
    request('/api/simulation/reset', { method: 'POST' }),

  addCar: (direction?: Direction, simulateError = false): Promise<CarSnapshot> =>
    request('/api/cars', {
      method: 'POST',
      body: JSON.stringify({
        direction: direction ?? null,
        simulate_error: simulateError,
      }),
    }),

  configureAutoTraffic: (
    enabled: boolean,
    intervalMs?: number
  ): Promise<SimulationStateSnapshot> =>
    request('/api/simulation/auto-traffic', {
      method: 'POST',
      body: JSON.stringify({
        enabled,
        interval_ms: intervalMs ?? null,
      }),
    }),

  setSpeed: (speed: number): Promise<SimulationStateSnapshot> =>
    request('/api/simulation/speed', {
      method: 'POST',
      body: JSON.stringify({ speed }),
    }),

  getStatistics: (): Promise<StatisticsSnapshot> => request('/api/statistics'),

  runRaceDemo: (
    numThreads: number,
    incrementsPerThread: number,
    mode: 'unsynchronized' | 'synchronized' | 'compare' = 'compare'
  ): Promise<RaceDemoResponse> =>
    request('/api/race-demo', {
      method: 'POST',
      body: JSON.stringify({
        num_threads: numThreads,
        increments_per_thread: incrementsPerThread,
        mode,
      }),
    }),
};
