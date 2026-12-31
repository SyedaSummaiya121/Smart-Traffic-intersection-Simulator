import React from 'react';
import {
  CheckCircle2,
  Cpu,
  Lock,
  LockOpen,
  ShieldCheck,
} from 'lucide-react';
import type {
  MutexSnapshot,
  SchedulerSnapshot,
  ThreadSummary,
} from '../../types/simulation';

interface SynchronizationMonitorProps {
  mutex: MutexSnapshot;
  threads: ThreadSummary;
  scheduler: SchedulerSnapshot;
}

export const SynchronizationMonitor: React.FC<SynchronizationMonitorProps> = ({
  mutex,
  threads,
  scheduler,
}) => {
  return (
    <div className="glass-panel rounded-2xl p-4 flex flex-col gap-3.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-cyan-400" />
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-100">
            Synchronization Monitor
          </h2>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-300">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Deadlock-Free
        </span>
      </div>

      {/* Mutex & Critical Section Status */}
      <div
        className={`rounded-xl p-3 border ${
          mutex.locked
            ? 'bg-rose-500/10 border-rose-500/40'
            : 'bg-emerald-500/10 border-emerald-500/35'
        }`}
      >
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            {mutex.locked ? (
              <Lock className="w-4 h-4 text-rose-400" />
            ) : (
              <LockOpen className="w-4 h-4 text-emerald-400" />
            )}
            <span className="text-xs font-bold uppercase tracking-wider text-slate-100">
              {mutex.locked ? 'Mutex Acquired' : 'Mutex Released / Free'}
            </span>
          </div>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold ${
              mutex.critical_section_occupied
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            {mutex.critical_section_occupied ? 'CS OCCUPIED' : 'CS FREE'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
          <div className="bg-slate-950/60 rounded-lg px-2.5 py-1.5">
            <span className="text-slate-500 block text-[10px]">CURRENT HOLDER</span>
            <span className="text-slate-100">
              {mutex.holder_car_id
                ? `${mutex.holder_car_id} (${mutex.holder_direction})`
                : 'None'}
            </span>
          </div>
          <div className="bg-slate-950/60 rounded-lg px-2.5 py-1.5">
            <span className="text-slate-500 block text-[10px]">PYTHON THREAD ID</span>
            <span className="text-cyan-300">
              {mutex.holder_thread_id ? `TID ${mutex.holder_thread_id}` : '—'}
            </span>
          </div>
          <div className="bg-slate-950/60 rounded-lg px-2.5 py-1.5">
            <span className="text-slate-500 block text-[10px]">ACQUIRED / RELEASED</span>
            <span className="text-slate-200">
              {mutex.total_acquisitions} / {mutex.total_releases}
            </span>
          </div>
          <div className="bg-slate-950/60 rounded-lg px-2.5 py-1.5">
            <span className="text-slate-500 block text-[10px]">FAULT RECOVERIES</span>
            <span className="text-amber-300">{mutex.exceptions_recovered} safe</span>
          </div>
        </div>
      </div>

      {/* Thread Lifecycle Breakdown */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
          <Cpu className="w-3.5 h-3.5 text-cyan-400" />
          Thread Lifecycle States
        </div>
        <div className="grid grid-cols-4 gap-1.5 text-center">
          <div className="rounded-lg bg-amber-500/10 border border-amber-500/25 py-2 px-1">
            <div className="text-sm font-bold font-mono text-amber-300">
              {threads.waiting_threads}
            </div>
            <div className="text-[10px] text-slate-400">Waiting</div>
          </div>
          <div className="rounded-lg bg-cyan-500/10 border border-cyan-500/25 py-2 px-1">
            <div className="text-sm font-bold font-mono text-cyan-300">
              {threads.running_threads}
            </div>
            <div className="text-[10px] text-slate-400">Running</div>
          </div>
          <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 py-2 px-1">
            <div className="text-sm font-bold font-mono text-emerald-300">
              {threads.completed_threads}
            </div>
            <div className="text-[10px] text-slate-400">Completed</div>
          </div>
          <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 py-2 px-1">
            <div className="text-sm font-bold font-mono text-rose-300">
              {threads.error_threads}
            </div>
            <div className="text-[10px] text-slate-400">Recovered</div>
          </div>
        </div>
      </div>

      {/* Round-Robin Scheduler Decision Box */}
      <div className="rounded-xl bg-slate-900/80 border border-slate-800 px-3 py-2.5 space-y-1">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-cyan-300 uppercase tracking-wider">
            Round-Robin Decision
          </span>
          <span className="font-mono text-slate-400">
            Cycles: {scheduler.cycles_completed}
          </span>
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">
          {scheduler.last_decision_reason}
        </p>
      </div>
    </div>
  );
};
