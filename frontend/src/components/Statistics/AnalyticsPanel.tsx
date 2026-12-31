import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Clock, Scale, TrendingUp } from 'lucide-react';
import { DIRECTIONS_ORDER, type StatisticsSnapshot } from '../../types/simulation';

interface AnalyticsPanelProps {
  statistics: StatisticsSnapshot;
}

export const AnalyticsPanel: React.FC<AnalyticsPanelProps> = ({ statistics }) => {
  const directionData = DIRECTIONS_ORDER.map((dir) => ({
    direction: dir,
    served: statistics.cars_served_by_direction[dir] ?? 0,
    waiting: statistics.queue_lengths[dir] ?? 0,
    avgWaitMs: statistics.average_waiting_time_by_direction_ms[dir] ?? 0,
  }));

  const timelineData =
    statistics.timeline.length > 0
      ? statistics.timeline
      : [
          {
            elapsed_s: 0,
            cars_served: statistics.cars_served,
            cars_waiting: statistics.cars_waiting,
            active_threads: statistics.threads.active_threads,
            avg_wait_ms: statistics.average_waiting_time_ms,
          },
        ];

  return (
    <div className="space-y-4">
      {/* Top Fairness Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="glass-panel rounded-2xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-300">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-400">Starvation Prevention Proof</div>
            <div className="text-lg font-bold font-mono text-white">
              Max Wait: {(statistics.max_waiting_time_ms / 1000).toFixed(2)}s
            </div>
            <div className="text-[11px] text-slate-400">
              Bounded by Round-Robin directional turns
            </div>
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-300">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-400">Throughput Completed</div>
            <div className="text-lg font-bold font-mono text-white">
              {statistics.cars_served} / {statistics.total_cars} cars
            </div>
            <div className="text-[11px] text-slate-400">
              100% real backend thread completions
            </div>
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center text-violet-300">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-400">Average Waiting Time</div>
            <div className="text-lg font-bold font-mono text-white">
              {statistics.average_waiting_time_ms.toFixed(0)} ms
            </div>
            <div className="text-[11px] text-slate-400">
              Measured from queue entry to critical section entry
            </div>
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Cars Served & Queued by Direction
              </h3>
              <p className="text-xs text-slate-400">
                Verifies balanced Round-Robin distribution across all 4 roads
              </p>
            </div>
            <BarChart3 className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={directionData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="direction" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '10px',
                    color: '#f8fafc',
                  }}
                />
                <Legend />
                <Bar dataKey="served" name="Cars Served" fill="#10b981" radius={[6, 6, 0, 0]} />
                <Bar dataKey="waiting" name="Currently Waiting" fill="#f59e0b" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Average Waiting Time by Direction (ms)
              </h3>
              <p className="text-xs text-slate-400">
                Live latency measured per FIFO directional queue
              </p>
            </div>
            <Clock className="w-4 h-4 text-violet-400" />
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={directionData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="direction" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '10px',
                    color: '#f8fafc',
                  }}
                />
                <Bar dataKey="avgWaitMs" name="Avg Wait (ms)" fill="#38bdf8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Simulation Activity Timeline */}
      <div className="glass-panel rounded-2xl p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Simulation Activity & Thread Concurrency Timeline
            </h3>
            <p className="text-xs text-slate-400">
              Historical progression of cars served, waiting queue depth, and active Python worker threads
            </p>
          </div>
          <TrendingUp className="w-4 h-4 text-cyan-400" />
        </div>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={timelineData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis
                dataKey="elapsed_s"
                stroke="#94a3b8"
                fontSize={12}
                tickFormatter={(v) => `${v}s`}
              />
              <YAxis stroke="#94a3b8" fontSize={12} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  borderColor: '#334155',
                  borderRadius: '10px',
                  color: '#f8fafc',
                }}
              />
              <Legend />
              <Area
                type="monotone"
                dataKey="cars_served"
                name="Total Served"
                stroke="#10b981"
                fill="#10b981"
                fillOpacity={0.2}
              />
              <Area
                type="monotone"
                dataKey="cars_waiting"
                name="Waiting in Queues"
                stroke="#f59e0b"
                fill="#f59e0b"
                fillOpacity={0.2}
              />
              <Area
                type="monotone"
                dataKey="active_threads"
                name="Active Threads"
                stroke="#38bdf8"
                fill="#38bdf8"
                fillOpacity={0.2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
