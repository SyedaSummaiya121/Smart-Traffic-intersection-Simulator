import React from 'react';
import { AnimatePresence } from 'framer-motion';
import { Lock, LockOpen } from 'lucide-react';
import type {
  CarSnapshot,
  Direction,
  SimulationStateSnapshot,
} from '../../types/simulation';
import { CarSprite } from '../Cars/CarSprite';
import { TrafficSignalPod } from '../TrafficSignals/TrafficSignalPod';

interface IntersectionCanvasProps {
  state: SimulationStateSnapshot;
}

function getWaitingSlotPosition(direction: Direction, index: number): { x: number; y: number } {
  const clampedIdx = Math.min(index, 3);
  const step = 46;
  switch (direction) {
    case 'NORTH':
      return { x: 265, y: 186 - clampedIdx * step };
    case 'SOUTH':
      return { x: 335, y: 414 + clampedIdx * step };
    case 'WEST':
      return { x: 186 - clampedIdx * step, y: 335 };
    case 'EAST':
      return { x: 414 + clampedIdx * step, y: 265 };
  }
}

function getCrossingPath(direction: Direction): {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
} {
  switch (direction) {
    case 'NORTH':
      return { startX: 265, startY: 195, endX: 265, endY: 565 };
    case 'SOUTH':
      return { startX: 335, startY: 405, endX: 335, endY: 35 };
    case 'WEST':
      return { startX: 195, startY: 335, endX: 565, endY: 335 };
    case 'EAST':
      return { startX: 405, startY: 265, endX: 35, endY: 265 };
  }
}

export const IntersectionCanvas: React.FC<IntersectionCanvasProps> = ({ state }) => {
  const { signals, queues, mutex, scheduler, active_cars, simulation_speed, status } = state;

  const carMap = new Map<string, CarSnapshot>();
  active_cars.forEach((c) => carMap.set(c.car_id, c));

  // Build visible waiting cars from each FIFO queue (up to 4 visible slots per lane + overflow badge).
  const waitingCars: Array<{ car: CarSnapshot; x: number; y: number }> = [];
  (['NORTH', 'SOUTH', 'EAST', 'WEST'] as Direction[]).forEach((dir) => {
    const ids = queues[dir]?.waiting_car_ids ?? [];
    ids.slice(0, 4).forEach((id, idx) => {
      const car = carMap.get(id) ?? {
        car_id: id,
        direction: dir,
        state: 'WAITING',
        thread_id: null,
        thread_name: null,
        color: '#38bdf8',
        arrival_time: 0,
        wait_start_time: null,
        authorized_time: null,
        entry_time: null,
        exit_time: null,
        completion_time: null,
        waiting_duration_ms: 0,
        crossing_progress: 0,
        error_message: null,
      };
      const pos = getWaitingSlotPosition(dir, idx);
      waitingCars.push({ car, x: pos.x, y: pos.y });
    });
  });

  // Currently crossing car(s) — mutually exclusive (1 at a time in critical section).
  const crossingCars = active_cars.filter(
    (c) => c.state === 'CROSSING' || c.state === 'AUTHORIZED'
  );

  const crossingDurationS = 1.4 / Math.max(0.25, simulation_speed);

  return (
    <div className="glass-panel rounded-2xl p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold tracking-wide text-slate-100 uppercase">
            Four-Way Synchronized Intersection
          </h2>
          <p className="text-xs text-slate-400">
            Central critical section protected by a single OS{' '}
            <code className="text-cyan-300 font-mono">threading.Lock</code>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono border ${
              mutex.locked
                ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
            }`}
          >
            {mutex.locked ? <Lock className="w-3.5 h-3.5" /> : <LockOpen className="w-3.5 h-3.5" />}
            <span>
              {mutex.locked && mutex.holder_car_id
                ? `LOCKED (${mutex.holder_car_id})`
                : 'MUTEX FREE'}
            </span>
          </div>
          <div className="px-2.5 py-1 rounded-full text-xs font-mono bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
            RR Pointer: {scheduler.pointer_direction}
          </div>
        </div>
      </div>

      {/* Main SVG Intersection */}
      <div className="relative w-full aspect-square max-h-[540px] mx-auto rounded-xl overflow-hidden border border-slate-800 bg-[#050a14]">
        <svg viewBox="0 0 600 600" className="w-full h-full select-none">
          <defs>
            <pattern id="grid" width="30" height="30" patternUnits="userSpaceOnUse">
              <path d="M 30 0 L 0 0 0 30" fill="none" stroke="#0f172a" strokeWidth="1" />
            </pattern>
            <linearGradient id="asphalt" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#172033" />
              <stop offset="100%" stopColor="#111827" />
            </linearGradient>
          </defs>

          {/* Background terrain + subtle engineering grid */}
          <rect width="600" height="600" fill="#070d1a" />
          <rect width="600" height="600" fill="url(#grid)" opacity="0.6" />

          {/* Grass / Urban quadrants */}
          <rect x="12" y="12" width="206" height="206" rx="16" fill="#0b1526" stroke="#1e293b" />
          <rect x="382" y="12" width="206" height="206" rx="16" fill="#0b1526" stroke="#1e293b" />
          <rect x="12" y="382" width="206" height="206" rx="16" fill="#0b1526" stroke="#1e293b" />
          <rect x="382" y="382" width="206" height="206" rx="16" fill="#0b1526" stroke="#1e293b" />

          {/* Roads */}
          <rect x="230" y="0" width="140" height="600" fill="url(#asphalt)" />
          <rect x="0" y="230" width="600" height="140" fill="url(#asphalt)" />

          {/* Road borders */}
          <line x1="230" y1="0" x2="230" y2="230" stroke="#334155" strokeWidth="2" />
          <line x1="370" y1="0" x2="370" y2="230" stroke="#334155" strokeWidth="2" />
          <line x1="230" y1="370" x2="230" y2="600" stroke="#334155" strokeWidth="2" />
          <line x1="370" y1="370" x2="370" y2="600" stroke="#334155" strokeWidth="2" />
          <line x1="0" y1="230" x2="230" y2="230" stroke="#334155" strokeWidth="2" />
          <line x1="0" y1="370" x2="230" y2="370" stroke="#334155" strokeWidth="2" />
          <line x1="370" y1="230" x2="600" y2="230" stroke="#334155" strokeWidth="2" />
          <line x1="370" y1="370" x2="600" y2="370" stroke="#334155" strokeWidth="2" />

          {/* Center dashed lane dividers */}
          <line x1="300" y1="0" x2="300" y2="215" stroke="#f59e0b" strokeWidth="2" strokeDasharray="10 10" opacity="0.65" />
          <line x1="300" y1="385" x2="300" y2="600" stroke="#f59e0b" strokeWidth="2" strokeDasharray="10 10" opacity="0.65" />
          <line x1="0" y1="300" x2="215" y2="300" stroke="#f59e0b" strokeWidth="2" strokeDasharray="10 10" opacity="0.65" />
          <line x1="385" y1="300" x2="600" y2="300" stroke="#f59e0b" strokeWidth="2" strokeDasharray="10 10" opacity="0.65" />

          {/* Stop lines */}
          <line x1="234" y1="215" x2="298" y2="215" stroke="#e2e8f0" strokeWidth="4" />
          <line x1="302" y1="385" x2="366" y2="385" stroke="#e2e8f0" strokeWidth="4" />
          <line x1="215" y1="302" x2="215" y2="366" stroke="#e2e8f0" strokeWidth="4" />
          <line x1="385" y1="234" x2="385" y2="298" stroke="#e2e8f0" strokeWidth="4" />

          {/* Crosswalk zebra markings */}
          {[238, 254, 270, 286, 306, 322, 338, 354].map((pos) => (
            <React.Fragment key={pos}>
              <rect x={pos} y={220} width={8} height={8} fill="#475569" opacity={0.5} />
              <rect x={pos} y={372} width={8} height={8} fill="#475569" opacity={0.5} />
              <rect x={220} y={pos} width={8} height={8} fill="#475569" opacity={0.5} />
              <rect x={372} y={pos} width={8} height={8} fill="#475569" opacity={0.5} />
            </React.Fragment>
          ))}

          {/* Directional flow arrows on asphalt */}
          <text x="265" y="42" textAnchor="middle" fill="#64748b" fontSize="14" opacity="0.55">↓</text>
          <text x="335" y="568" textAnchor="middle" fill="#64748b" fontSize="14" opacity="0.55">↑</text>
          <text x="32" y="340" textAnchor="middle" fill="#64748b" fontSize="14" opacity="0.55">→</text>
          <text x="568" y="270" textAnchor="middle" fill="#64748b" fontSize="14" opacity="0.55">←</text>

          {/* Critical Section Zone */}
          <rect
            x="232"
            y="232"
            width="136"
            height="136"
            rx="12"
            fill={mutex.critical_section_occupied ? '#082f49' : '#0b1324'}
            fillOpacity={0.78}
            stroke={mutex.critical_section_occupied ? '#22d3ee' : '#334155'}
            strokeWidth={mutex.critical_section_occupied ? 2.5 : 1.5}
            strokeDasharray={mutex.critical_section_occupied ? undefined : '6 4'}
          />
          <text
            x="300"
            y="293"
            textAnchor="middle"
            fill={mutex.critical_section_occupied ? '#67e8f9' : '#475569'}
            fontSize="9"
            fontWeight="700"
            letterSpacing="1"
            fontFamily="ui-monospace, monospace"
          >
            CRITICAL SECTION
          </text>
          <text
            x="300"
            y="309"
            textAnchor="middle"
            fill={mutex.critical_section_occupied ? '#38bdf8' : '#334155'}
            fontSize="8.5"
            fontFamily="ui-monospace, monospace"
          >
            {mutex.holder_car_id ? `OCCUPIED: ${mutex.holder_car_id}` : 'MUTEX UNLOCKED'}
          </text>

          {/* Quadrant Labels & Queue Badges */}
          <g>
            <text x="115" y="42" textAnchor="middle" fill="#64748b" fontSize="10" fontWeight="700">
              NORTH APPROACH
            </text>
            <text x="115" y="58" textAnchor="middle" fill="#38bdf8" fontSize="11" fontFamily="ui-monospace, monospace">
              Queue: {queues.NORTH?.count ?? 0}
            </text>

            <text x="485" y="42" textAnchor="middle" fill="#64748b" fontSize="10" fontWeight="700">
              EAST APPROACH
            </text>
            <text x="485" y="58" textAnchor="middle" fill="#38bdf8" fontSize="11" fontFamily="ui-monospace, monospace">
              Queue: {queues.EAST?.count ?? 0}
            </text>

            <text x="115" y="548" textAnchor="middle" fill="#64748b" fontSize="10" fontWeight="700">
              WEST APPROACH
            </text>
            <text x="115" y="564" textAnchor="middle" fill="#38bdf8" fontSize="11" fontFamily="ui-monospace, monospace">
              Queue: {queues.WEST?.count ?? 0}
            </text>

            <text x="485" y="548" textAnchor="middle" fill="#64748b" fontSize="10" fontWeight="700">
              SOUTH APPROACH
            </text>
            <text x="485" y="564" textAnchor="middle" fill="#38bdf8" fontSize="11" fontFamily="ui-monospace, monospace">
              Queue: {queues.SOUTH?.count ?? 0}
            </text>
          </g>

          {/* Four Traffic Signals */}
          <TrafficSignalPod
            direction="NORTH"
            color={signals.NORTH}
            x={192}
            y={152}
            isPointer={scheduler.pointer_direction === 'NORTH'}
          />
          <TrafficSignalPod
            direction="EAST"
            color={signals.EAST}
            x={386}
            y={152}
            isPointer={scheduler.pointer_direction === 'EAST'}
          />
          <TrafficSignalPod
            direction="WEST"
            color={signals.WEST}
            x={192}
            y={390}
            isPointer={scheduler.pointer_direction === 'WEST'}
          />
          <TrafficSignalPod
            direction="SOUTH"
            color={signals.SOUTH}
            x={386}
            y={390}
            isPointer={scheduler.pointer_direction === 'SOUTH'}
          />

          {/* Waiting Cars in FIFO lanes */}
          <AnimatePresence>
            {waitingCars.map(({ car, x, y }) => (
              <CarSprite key={`wait-${car.car_id}`} car={car} x={x} y={y} />
            ))}
          </AnimatePresence>

          {/* Crossing Car inside Critical Section */}
          <AnimatePresence>
            {crossingCars.map((car) => {
              const path = getCrossingPath(car.direction);
              return (
                <CarSprite
                  key={`cross-${car.car_id}`}
                  car={car}
                  x={path.startX}
                  y={path.startY}
                  targetX={path.endX}
                  targetY={path.endY}
                  isCrossing
                  crossingDurationS={crossingDurationS}
                  isPaused={status === 'PAUSED'}
                />
              );
            })}
          </AnimatePresence>
        </svg>

        {/* Paused Overlay Pill */}
        {status === 'PAUSED' && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200 text-xs font-semibold backdrop-blur-md">
            SIMULATION PAUSED — THREADS SUSPENDED SAFELY
          </div>
        )}
      </div>
    </div>
  );
};
