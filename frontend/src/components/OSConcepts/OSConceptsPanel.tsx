import React, { useState } from 'react';
import {
  AlertOctagon,
  BookOpen,
  CheckCircle2,
  Cpu,
  FlaskConical,
  GitBranch,
  Lock,
  RefreshCw,
  Scale,
  ShieldAlert,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { simulationApi } from '../../services/api';
import type { RaceDemoSingleResult } from '../../types/simulation';

const CONCEPTS = [
  {
    title: 'Process vs Thread',
    icon: Cpu,
    badge: 'Concurrency Unit',
    summary:
      'A Process is an isolated program instance with its own memory space (here, the FastAPI backend). A Thread is a lightweight execution unit inside that process sharing memory.',
    implementation:
      'Each arriving car spawns a real Python threading.Thread (CarWorker) inside the backend process, sharing queues, statistics, and the intersection mutex.',
  },
  {
    title: 'Mutual Exclusion',
    icon: Lock,
    badge: 'Safety Property',
    summary:
      'Guarantees that at most one thread can execute inside a protected region at any moment, preventing conflicting concurrent access.',
    implementation:
      'Protected by SynchronizationManager using an actual Python threading.Lock. Only one vehicle thread holds the lock while crossing.',
  },
  {
    title: 'Critical Section',
    icon: ShieldAlert,
    badge: 'Shared Resource',
    summary:
      'The code segment or shared resource where concurrent threads read/write shared state and must not overlap.',
    implementation:
      'The central intersection box (x: 232..368, y: 232..368) is modeled as the shared critical section with recorded entry and exit timestamps.',
  },
  {
    title: 'Mutex (threading.Lock)',
    icon: Lock,
    badge: 'Synchronization Primitive',
    summary:
      'A binary locking object that allows one thread to acquire ownership while other contending threads wait until release.',
    implementation:
      'CarWorker threads enter via a Python context manager (with sync_manager.critical_section(...)) ensuring deterministic acquire and release.',
  },
  {
    title: 'Race Condition',
    icon: AlertOctagon,
    badge: 'Concurrency Bug',
    summary:
      'Occurs when multiple threads read and modify shared data concurrently without synchronization, causing lost updates and corrupted state.',
    implementation:
      'Keep traffic safe with locks, and test real race conditions interactively below by comparing unsynchronized vs locked counter threads.',
  },
  {
    title: 'Deadlock Prevention',
    icon: GitBranch,
    badge: 'Liveness Guarantee',
    summary:
      'Deadlock occurs when threads wait forever in a cycle for locks held by one another (Coffman conditions).',
    implementation:
      'Prevented structurally via a single intersection mutex (no circular wait), waiting on authorization events without holding locks, and try/finally release on faults.',
  },
  {
    title: 'Starvation Prevention',
    icon: Scale,
    badge: 'Fairness Guarantee',
    summary:
      'Starvation happens when one busy thread/direction monopolizes a resource while others wait indefinitely.',
    implementation:
      'TrafficController rotates turns fairly across North, South, East, and West and tracks maximum waiting time to verify bounded wait.',
  },
  {
    title: 'Round-Robin Scheduling',
    icon: RefreshCw,
    badge: 'CPU / Resource Scheduling',
    summary:
      'A fair cyclic scheduling policy that visits each ready queue in rotating order without bias.',
    implementation:
      'TrafficController maintains a rotating pointer across the four FIFO queues, skipping empty queues immediately so no time is wasted.',
  },
];

export const OSConceptsPanel: React.FC = () => {
  const [numThreads, setNumThreads] = useState(10);
  const [increments, setIncrements] = useState(100);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<RaceDemoSingleResult[]>([]);

  const runDemo = async (mode: 'unsynchronized' | 'synchronized' | 'compare') => {
    setLoading(true);
    setError(null);
    try {
      const response = await simulationApi.runRaceDemo(numThreads, increments, mode);
      setResults(response.results);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run race condition demo');
    } finally {
      setLoading(false);
    }
  };

  const chartData = results.map((r) => ({
    mode: r.synchronized ? 'Synchronized (Lock)' : 'Unsynchronized (Race)',
    expected: r.expected_value,
    actual: r.actual_value,
    lost: r.lost_updates,
  }));

  return (
    <div className="space-y-6">
      {/* Interactive Educational Race Condition Lab */}
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-300 shrink-0">
              <FlaskConical className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                Educational Race Condition Laboratory (Live Python Backend Threads)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Spawns real Python threads performing non-atomic read-modify-write updates on a
                shared counter — comparing unprotected execution against a{' '}
                <code className="text-cyan-300 font-mono">threading.Lock</code>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => runDemo('unsynchronized')}
              disabled={loading}
              className="px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
            >
              Run Unsynchronized
            </button>
            <button
              type="button"
              onClick={() => runDemo('synchronized')}
              disabled={loading}
              className="px-3 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
            >
              Run Synchronized
            </button>
            <button
              type="button"
              onClick={() => runDemo('compare')}
              disabled={loading}
              className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Running Threads...' : 'Compare Both Modes'}
            </button>
          </div>
        </div>

        {/* Parameters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-950/60 border border-slate-800 rounded-xl p-3.5">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-400">Concurrent Python Threads</span>
              <span className="font-mono text-cyan-300 font-semibold">{numThreads} threads</span>
            </div>
            <input
              type="range"
              min={2}
              max={30}
              value={numThreads}
              onChange={(e) => setNumThreads(Number(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-400">Increments Per Thread</span>
              <span className="font-mono text-cyan-300 font-semibold">{increments} ops</span>
            </div>
            <input
              type="range"
              min={20}
              max={300}
              step={20}
              value={increments}
              onChange={(e) => setIncrements(Number(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>
        </div>

        {error && (
          <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        {/* Comparison Results */}
        {results.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-1">
            <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {results.map((res) => (
                <div
                  key={res.mode}
                  className={`rounded-xl p-4 border ${
                    res.synchronized
                      ? 'bg-emerald-500/10 border-emerald-500/35'
                      : 'bg-rose-500/10 border-rose-500/35'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-white">
                      {res.synchronized ? 'Synchronized (Mutex)' : 'Unsynchronized (No Lock)'}
                    </span>
                    {res.synchronized ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <AlertOctagon className="w-4 h-4 text-rose-400" />
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 font-mono text-xs mb-3">
                    <div className="bg-slate-950/60 rounded-lg p-2">
                      <div className="text-[10px] text-slate-400">EXPECTED</div>
                      <div className="text-sm font-bold text-slate-100">{res.expected_value}</div>
                    </div>
                    <div className="bg-slate-950/60 rounded-lg p-2">
                      <div className="text-[10px] text-slate-400">ACTUAL</div>
                      <div
                        className={`text-sm font-bold ${
                          res.lost_updates === 0 ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {res.actual_value}
                      </div>
                    </div>
                    <div className="bg-slate-950/60 rounded-lg p-2">
                      <div className="text-[10px] text-slate-400">LOST UPDATES</div>
                      <div
                        className={`text-sm font-bold ${
                          res.lost_updates === 0 ? 'text-emerald-300' : 'text-rose-400'
                        }`}
                      >
                        {res.lost_updates}
                      </div>
                    </div>
                    <div className="bg-slate-950/60 rounded-lg p-2">
                      <div className="text-[10px] text-slate-400">DURATION</div>
                      <div className="text-sm font-bold text-cyan-300">{res.duration_ms} ms</div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">{res.explanation}</p>
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="mode" stroke="#94a3b8" fontSize={10} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '10px',
                      color: '#f8fafc',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="expected" name="Expected" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="actual" name="Actual" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="lost" name="Lost Updates" fill="#ef4444" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      {/* OS Concepts Learning Grid */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-cyan-400" />
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-100">
            Operating Systems Concepts Implemented in This Simulator
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {CONCEPTS.map((c) => {
            const Icon = c.icon;
            return (
              <div
                key={c.title}
                className="glass-panel rounded-2xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-300">
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-slate-800 text-slate-300 border border-slate-700">
                      {c.badge}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-white">{c.title}</h3>
                  <p className="text-xs text-slate-300 leading-relaxed">{c.summary}</p>
                </div>
                <div className="rounded-xl bg-slate-950/75 border border-slate-800/80 p-2.5 text-[11px] text-cyan-200/90 leading-relaxed">
                  <strong className="text-cyan-400 block mb-0.5">In This Project:</strong>
                  {c.implementation}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
