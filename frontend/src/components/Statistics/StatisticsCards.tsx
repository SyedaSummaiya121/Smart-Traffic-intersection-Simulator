import React from 'react';
import {
  Car,
  CheckCircle2,
  Clock,
  Cpu,
  Hourglass,
  Lock,
  LockOpen,
} from 'lucide-react';
import type { MutexSnapshot, StatisticsSnapshot } from '../../types/simulation';

interface StatisticsCardsProps {
  statistics: StatisticsSnapshot;
  mutex: MutexSnapshot;
}

export const StatisticsCards: React.FC<StatisticsCardsProps> = ({ statistics, mutex }) => {
  const cards = [
    {
      label: 'Total Cars',
      value: statistics.total_cars,
      sub: 'Spawned threads',
      icon: Car,
      accent: 'text-sky-400 bg-sky-500/10 border-sky-500/30',
    },
    {
      label: 'Cars Served',
      value: statistics.cars_served,
      sub: 'Completed safely',
      icon: CheckCircle2,
      accent: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30',
    },
    {
      label: 'Cars Waiting',
      value: statistics.cars_waiting,
      sub: 'Across 4 FIFO queues',
      icon: Hourglass,
      accent: 'text-amber-400 bg-amber-500/10 border-amber-500/30',
    },
    {
      label: 'Avg Wait Time',
      value: `${(statistics.average_waiting_time_ms / 1000).toFixed(2)}s`,
      sub: `Max: ${(statistics.max_waiting_time_ms / 1000).toFixed(2)}s`,
      icon: Clock,
      accent: 'text-violet-400 bg-violet-500/10 border-violet-500/30',
    },
    {
      label: 'Active Threads',
      value: statistics.threads.active_threads,
      sub: `${statistics.threads.waiting_threads} wait · ${statistics.threads.running_threads} run`,
      icon: Cpu,
      accent: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/30',
    },
    {
      label: 'Mutex Status',
      value: mutex.locked ? 'LOCKED' : 'FREE',
      sub: mutex.holder_car_id ? `Holder: ${mutex.holder_car_id}` : 'Critical section open',
      icon: mutex.locked ? Lock : LockOpen,
      accent: mutex.locked
        ? 'text-rose-400 bg-rose-500/10 border-rose-500/30'
        : 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30',
    },
  ];

  return (
    <section className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="glass-panel rounded-xl px-3.5 py-3 flex items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                {card.label}
              </p>
              <p className="text-xl font-bold font-mono text-white mt-0.5 truncate">
                {card.value}
              </p>
              <p className="text-[11px] text-slate-400 truncate mt-0.5">{card.sub}</p>
            </div>
            <div className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${card.accent}`}>
              <Icon className="w-4 h-4" />
            </div>
          </div>
        );
      })}
    </section>
  );
};
