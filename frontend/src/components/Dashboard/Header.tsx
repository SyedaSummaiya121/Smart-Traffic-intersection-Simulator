import React from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Clock,
  Cpu,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { ConnectionStatus, SimulationStatus } from '../../types/simulation';

export type DashboardTab = 'simulator' | 'analytics' | 'concepts';

interface HeaderProps {
  status: SimulationStatus;
  connectionStatus: ConnectionStatus;
  clockSeconds: number;
  activeTab: DashboardTab;
  onTabChange: (tab: DashboardTab) => void;
}

function formatClock(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export const Header: React.FC<HeaderProps> = ({
  status,
  connectionStatus,
  clockSeconds,
  activeTab,
  onTabChange,
}) => {
  const statusBadge =
    status === 'RUNNING'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
      : status === 'PAUSED'
      ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
      : 'bg-slate-700/40 text-slate-300 border-slate-600/50';

  const wsBadge =
    connectionStatus === 'connected'
      ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
      : connectionStatus === 'connecting'
      ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
      : 'bg-rose-500/15 text-rose-300 border-rose-500/40';

  return (
    <header className="glass-panel rounded-2xl px-4 py-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
      {/* Brand & Title */}
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-cyan-500/20 to-blue-600/30 border border-cyan-400/40 flex items-center justify-center shrink-0">
          <svg viewBox="0 0 36 36" className="w-7 h-7">
            <rect x="14" y="2" width="8" height="32" rx="2" fill="#38bdf8" opacity="0.3" />
            <rect x="2" y="14" width="32" height="8" rx="2" fill="#38bdf8" opacity="0.3" />
            <rect x="12" y="12" width="12" height="12" rx="3" fill="#06b6d4" opacity="0.85" />
            <circle cx="18" cy="18" r="3" fill="#020617" />
          </svg>
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-white">
              Smart Traffic Intersection Synchronization Simulator
            </h1>
          </div>
          <p className="text-xs text-slate-400">
            Operating Systems • Process Synchronization, Mutex Locks & Round-Robin Scheduling
          </p>
        </div>
      </div>

      {/* Navigation Tabs + Live Status Badges */}
      <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5">
        <nav className="flex items-center p-1 rounded-xl bg-slate-950/70 border border-slate-800">
          <button
            type="button"
            onClick={() => onTabChange('simulator')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              activeTab === 'simulator'
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            Live Simulator
          </button>
          <button
            type="button"
            onClick={() => onTabChange('analytics')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              activeTab === 'analytics'
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Analytics
          </button>
          <button
            type="button"
            onClick={() => onTabChange('concepts')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              activeTab === 'concepts'
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            OS Concepts & Race Demo
          </button>
        </nav>

        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${statusBadge}`}>
            <Cpu className="w-3.5 h-3.5" />
            {status}
          </span>

          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${wsBadge}`}>
            {connectionStatus === 'connected' ? (
              <Wifi className="w-3.5 h-3.5" />
            ) : (
              <WifiOff className="w-3.5 h-3.5" />
            )}
            {connectionStatus === 'connected'
              ? 'Backend WS'
              : connectionStatus === 'connecting'
              ? 'Connecting'
              : 'Offline'}
          </span>

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono bg-slate-900 text-slate-200 border border-slate-700">
            <Clock className="w-3.5 h-3.5 text-cyan-400" />
            {formatClock(clockSeconds)}
          </span>
        </div>
      </div>
    </header>
  );
};
