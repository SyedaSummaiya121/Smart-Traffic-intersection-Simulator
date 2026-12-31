import React from 'react';
import { ArrowRight, Layers } from 'lucide-react';
import {
  DIRECTIONS_ORDER,
  type Direction,
  type QueueSnapshot,
  type SchedulerSnapshot,
  type SignalColor,
} from '../../types/simulation';

interface QueueMonitorProps {
  queues: Record<Direction, QueueSnapshot>;
  signals: Record<Direction, SignalColor>;
  scheduler: SchedulerSnapshot;
}

export const QueueMonitor: React.FC<QueueMonitorProps> = ({
  queues,
  signals,
  scheduler,
}) => {
  return (
    <div className="glass-panel rounded-2xl p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-cyan-400" />
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-100">
            Directional FIFO Queues
          </h2>
        </div>
        <span className="text-[11px] font-mono text-slate-400">queue.Queue × 4</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2.5">
        {DIRECTIONS_ORDER.map((dir) => {
          const q = queues[dir];
          const sig = signals[dir];
          const isServing = scheduler.active_green_direction === dir;
          const isPointer = scheduler.pointer_direction === dir;

          return (
            <div
              key={dir}
              className={`rounded-xl p-3 border transition ${
                isServing
                  ? 'bg-emerald-500/10 border-emerald-500/40'
                  : isPointer
                  ? 'bg-cyan-500/5 border-cyan-500/30'
                  : 'bg-slate-900/60 border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      sig === 'GREEN'
                        ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                        : sig === 'YELLOW'
                        ? 'bg-amber-400 shadow-[0_0_8px_#fbbf24]'
                        : 'bg-rose-500'
                    }`}
                  />
                  <span className="text-xs font-bold tracking-wider text-slate-100">
                    {dir}
                  </span>
                  {isServing && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      SERVING
                    </span>
                  )}
                  {!isServing && isPointer && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                      NEXT RR
                    </span>
                  )}
                </div>

                <span className="text-xs font-mono text-slate-300">
                  Count: <strong className="text-white">{q?.count ?? 0}</strong>
                </span>
              </div>

              {/* Waiting Car IDs in FIFO order */}
              <div className="flex items-center gap-1.5 flex-wrap min-h-[26px]">
                {q && q.waiting_car_ids.length > 0 ? (
                  <>
                    <span className="text-[10px] uppercase font-mono text-slate-500 flex items-center gap-0.5">
                      HEAD <ArrowRight className="w-2.5 h-2.5" />
                    </span>
                    {q.waiting_car_ids.slice(0, 6).map((carId, idx) => (
                      <span
                        key={carId}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-mono border ${
                          idx === 0
                            ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40 font-semibold'
                            : 'bg-slate-800/90 text-slate-300 border-slate-700'
                        }`}
                      >
                        {carId}
                      </span>
                    ))}
                    {q.waiting_car_ids.length > 6 && (
                      <span className="text-[11px] font-mono text-slate-400">
                        +{q.waiting_car_ids.length - 6} more
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-xs text-slate-500 italic">
                    Queue empty (skipped by Round-Robin)
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
