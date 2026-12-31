import React, { useState } from 'react';
import {
  AlertTriangle,
  Gauge,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Shuffle,
  Sliders,
  Zap,
} from 'lucide-react';
import {
  DIRECTIONS_ORDER,
  type Direction,
  type SimulationStatus,
} from '../../types/simulation';

interface SimulationControlsProps {
  status: SimulationStatus;
  autoTraffic: boolean;
  autoIntervalMs: number;
  speed: number;
  busyAction: string | null;
  actionError: string | null;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onReset: () => void;
  onAddCar: (direction?: Direction, simulateError?: boolean) => void;
  onToggleAutoTraffic: (enabled: boolean, intervalMs?: number) => void;
  onSetSpeed: (speed: number) => void;
}

const SPEED_OPTIONS = [0.5, 1.0, 1.5, 2.0, 3.0];

export const SimulationControls: React.FC<SimulationControlsProps> = ({
  status,
  autoTraffic,
  autoIntervalMs,
  speed,
  busyAction,
  actionError,
  onStart,
  onPause,
  onResume,
  onReset,
  onAddCar,
  onToggleAutoTraffic,
  onSetSpeed,
}) => {
  const [localInterval, setLocalInterval] = useState(autoIntervalMs);

  return (
    <div className="glass-panel rounded-2xl p-4 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-cyan-400" />
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-100">
            Simulation Controls
          </h2>
        </div>
        <span className="text-[11px] font-mono text-slate-400">REST API → Backend</span>
      </div>

      {/* Primary Lifecycle Controls */}
      <div className="grid grid-cols-2 gap-2">
        {status === 'IDLE' && (
          <button
            type="button"
            onClick={onStart}
            disabled={busyAction !== null}
            className="col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Start
          </button>
        )}

        {status === 'RUNNING' && (
          <button
            type="button"
            onClick={onPause}
            disabled={busyAction !== null}
            className="col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs transition cursor-pointer disabled:opacity-50"
          >
            <Pause className="w-3.5 h-3.5 fill-current" />
            Pause
          </button>
        )}

        {status === 'PAUSED' && (
          <button
            type="button"
            onClick={onResume}
            disabled={busyAction !== null}
            className="col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Resume
          </button>
        )}

        <button
          type="button"
          onClick={onReset}
          disabled={busyAction !== null}
          className="col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-xs transition cursor-pointer disabled:opacity-50"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset
        </button>
      </div>

      {/* Add Cars Manually */}
      <div className="space-y-2 pt-1 border-t border-slate-800/80">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-300">Spawn Vehicle Thread</span>
          <button
            type="button"
            onClick={() => onAddCar(undefined, false)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-300 hover:text-cyan-200 cursor-pointer"
          >
            <Shuffle className="w-3 h-3" />
            Random
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {DIRECTIONS_ORDER.map((dir) => (
            <button
              key={dir}
              type="button"
              onClick={() => onAddCar(dir, false)}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900/90 hover:bg-cyan-500/15 border border-slate-700 hover:border-cyan-500/40 text-xs font-medium text-slate-200 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-cyan-400" />
              {dir}
            </button>
          ))}
        </div>
      </div>

      {/* Auto Traffic Generator */}
      <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-xs font-medium text-slate-300">Auto Traffic</span>
          </div>
          <button
            type="button"
            onClick={() => onToggleAutoTraffic(!autoTraffic, localInterval)}
            className={`px-3 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
              autoTraffic
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                : 'bg-slate-800 text-slate-400 border-slate-700'
            }`}
          >
            {autoTraffic ? 'ON' : 'OFF'}
          </button>
        </div>

        <div>
          <div className="flex justify-between text-[11px] text-slate-400 mb-1">
            <span>Arrival Interval</span>
            <span className="font-mono text-slate-200">{localInterval} ms</span>
          </div>
          <input
            type="range"
            min={400}
            max={3500}
            step={100}
            value={localInterval}
            onChange={(e) => setLocalInterval(Number(e.target.value))}
            onMouseUp={() => onToggleAutoTraffic(autoTraffic, localInterval)}
            onTouchEnd={() => onToggleAutoTraffic(autoTraffic, localInterval)}
            className="w-full accent-cyan-400 cursor-pointer"
          />
        </div>
      </div>

      {/* Simulation Speed */}
      <div className="space-y-2 pt-2 border-t border-slate-800/80">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Gauge className="w-3.5 h-3.5 text-cyan-400" />
            <span className="text-xs font-medium text-slate-300">Simulation Speed</span>
          </div>
          <span className="text-xs font-mono text-cyan-300">{speed.toFixed(1)}x</span>
        </div>

        <div className="grid grid-cols-5 gap-1.5">
          {SPEED_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => onSetSpeed(opt)}
              className={`py-1 rounded-lg text-[11px] font-mono border transition cursor-pointer ${
                Math.abs(speed - opt) < 0.05
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50 font-bold'
                  : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
              }`}
            >
              {opt}x
            </button>
          ))}
        </div>
      </div>

      {/* Deadlock / Exception Recovery Demo Button */}
      <div className="pt-2 border-t border-slate-800/80">
        <button
          type="button"
          onClick={() => onAddCar(undefined, true)}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs font-medium transition cursor-pointer"
          title="Spawns a car that raises a simulated error mid-crossing to prove try/finally releases the mutex safely"
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          Test Fault & Safe Lock Release
        </button>
      </div>

      {actionError && (
        <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
          {actionError}
        </div>
      )}
    </div>
  );
};
