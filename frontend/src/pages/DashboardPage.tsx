import React, { useState } from 'react';
import { DashboardTab, Header } from '../components/Dashboard/Header';
import { EventLog } from '../components/EventLog/EventLog';
import { IntersectionCanvas } from '../components/Intersection/IntersectionCanvas';
import { OSConceptsPanel } from '../components/OSConcepts/OSConceptsPanel';
import { QueueMonitor } from '../components/QueueMonitor/QueueMonitor';
import { SimulationControls } from '../components/SimulationControls/SimulationControls';
import { AnalyticsPanel } from '../components/Statistics/AnalyticsPanel';
import { StatisticsCards } from '../components/Statistics/StatisticsCards';
import { SynchronizationMonitor } from '../components/SynchronizationMonitor/SynchronizationMonitor';
import { useSimulation } from '../hooks/useSimulation';

export const DashboardPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<DashboardTab>('simulator');
  const {
    state,
    events,
    connectionStatus,
    actionError,
    busyAction,
    actions,
  } = useSimulation();

  return (
    <div className="min-h-screen w-full max-w-[1600px] mx-auto px-3 sm:px-5 py-4 space-y-4">
      <Header
        status={state.status}
        connectionStatus={connectionStatus}
        clockSeconds={state.statistics.simulation_clock_seconds}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />

      <StatisticsCards statistics={state.statistics} mutex={state.mutex} />

      {activeTab === 'simulator' && (
        <main className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Left Column: Controls + Directional FIFO Queues */}
          <div className="xl:col-span-3 space-y-4">
            <SimulationControls
              status={state.status}
              autoTraffic={state.auto_traffic}
              autoIntervalMs={state.auto_interval_ms}
              speed={state.simulation_speed}
              busyAction={busyAction}
              actionError={actionError}
              onStart={actions.start}
              onPause={actions.pause}
              onResume={actions.resume}
              onReset={actions.reset}
              onAddCar={actions.addCar}
              onToggleAutoTraffic={actions.toggleAutoTraffic}
              onSetSpeed={actions.setSpeed}
            />
            <QueueMonitor
              queues={state.queues}
              signals={state.signals}
              scheduler={state.scheduler}
            />
          </div>

          {/* Center Column: Four-Way SVG Intersection */}
          <div className="xl:col-span-5">
            <IntersectionCanvas state={state} />
          </div>

          {/* Right Column: Synchronization Monitor + Live Event Log */}
          <div className="xl:col-span-4 space-y-4">
            <SynchronizationMonitor
              mutex={state.mutex}
              threads={state.statistics.threads}
              scheduler={state.scheduler}
            />
            <EventLog events={events} />
          </div>
        </main>
      )}

      {activeTab === 'analytics' && <AnalyticsPanel statistics={state.statistics} />}

      {activeTab === 'concepts' && <OSConceptsPanel />}
    </div>
  );
};
