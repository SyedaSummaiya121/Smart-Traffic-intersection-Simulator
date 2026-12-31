import React, { useMemo, useState } from 'react';
import { Terminal } from 'lucide-react';
import type { EventType, SimulationEvent } from '../../types/simulation';

interface EventLogProps {
  events: SimulationEvent[];
}

type CategoryFilter = 'all' | 'sync' | 'scheduler' | 'cars' | 'errors';

function getCategory(type: EventType): Exclude<CategoryFilter, 'all'> {
  if (
    type === 'lock_acquired' ||
    type === 'lock_released' ||
    type === 'critical_section_entered' ||
    type === 'critical_section_exited'
  ) {
    return 'sync';
  }
  if (type === 'scheduler_decision' || type === 'signal_changed') {
    return 'scheduler';
  }
  if (type === 'simulation_error') {
    return 'errors';
  }
  return 'cars';
}

function getBadgeStyle(type: EventType): string {
  switch (type) {
    case 'lock_acquired':
    case 'critical_section_entered':
      return 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40';
    case 'lock_released':
    case 'critical_section_exited':
    case 'car_completed':
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
    case 'scheduler_decision':
    case 'signal_changed':
      return 'bg-violet-500/20 text-violet-300 border-violet-500/40';
    case 'car_waiting':
    case 'thread_waiting':
    case 'simulation_paused':
      return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
    case 'simulation_error':
      return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
    default:
      return 'bg-slate-700/50 text-slate-300 border-slate-600/50';
  }
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  return date.toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const EventLog: React.FC<EventLogProps> = ({ events }) => {
  const [filter, setFilter] = useState<CategoryFilter>('all');

  const filtered = useMemo(() => {
    if (filter === 'all') return events;
    return events.filter((e) => getCategory(e.type) === filter);
  }, [events, filter]);

  const filters: Array<{ id: CategoryFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'sync', label: 'Mutex / CS' },
    { id: 'scheduler', label: 'Scheduler' },
    { id: 'cars', label: 'Cars / Threads' },
    { id: 'errors', label: 'Errors' },
  ];

  return (
    <div className="glass-panel rounded-2xl p-4 flex flex-col gap-3 h-[370px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Terminal className="w-4 h-4 text-cyan-400" />
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-100">
            Live Synchronization Log
          </h2>
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition cursor-pointer ${
                filter === f.id
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40'
                  : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto pr-1 space-y-1.5 font-mono text-xs">
        {filtered.length === 0 ? (
          <div className="h-full flex items-center justify-center text-slate-500 text-xs">
            Waiting for backend WebSocket events... Spawn cars or press Start.
          </div>
        ) : (
          filtered.map((ev) => (
            <div
              key={`${ev.epoch}-${ev.seq}-${ev.type}`}
              className="rounded-lg bg-slate-950/75 border border-slate-800/80 px-2.5 py-1.5 flex flex-col gap-1"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-slate-500">
                    {formatTime(ev.timestamp)}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${getBadgeStyle(
                      ev.type
                    )}`}
                  >
                    {ev.type}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[10px]">
                  {ev.car_id && (
                    <span className="text-cyan-300 font-semibold">{ev.car_id}</span>
                  )}
                  {ev.direction && (
                    <span className="text-slate-400">{ev.direction}</span>
                  )}
                </div>
              </div>
              <p className="text-[11px] text-slate-300 font-sans leading-snug">
                {ev.message}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
