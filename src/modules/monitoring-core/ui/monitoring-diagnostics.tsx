'use client';

import { useMonitoringClient } from './monitoring-provider';

export function MonitoringDiagnostics() {
  const monitoring = useMonitoringClient();
  return (
    <section className="rounded-lg border bg-card/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold">Monitoring Engine</h2>
          <p className="text-xs text-muted-foreground">Read-only capacity and collection diagnostics.</p>
        </div>
        <span className="text-xs">{monitoring.status} · {monitoring.lastUpdatedAt ?? 'No update'}</span>
      </div>
      <div className="mt-3 grid gap-2 text-xs sm:grid-cols-4">
        <EngineMetric label="Engine running" value={String(monitoring.engine?.running ?? false)} />
        <EngineMetric label="Real polling" value={String(monitoring.engine?.realPollingEnabled ?? false)} />
        <EngineMetric label="Providers" value={monitoring.engine?.providerCount ?? 0} />
        <EngineMetric label="Planned tasks" value={monitoring.engine?.taskCount ?? 0} />
        <EngineMetric label="Executable tasks" value={monitoring.engine?.executableTaskCount ?? 0} />
        <EngineMetric label="Continuous" value={monitoring.engine?.policies?.continuous ?? 0} />
        <EngineMetric label="Event-driven active" value={monitoring.engine?.policies?.eventDriven ?? 0} />
        <EngineMetric label="Not monitored / cache" value={`${monitoring.engine?.policies?.notMonitored ?? 0} / ${monitoring.engine?.state.length ?? 0}`} />
        <EngineMetric label="Concurrency / peak" value={`${monitoring.engine?.schedulerDiagnostics?.concurrency ?? 0} / ${monitoring.engine?.schedulerDiagnostics?.maximumActive ?? 0}`} />
        <EngineMetric label="Average queue depth" value={monitoring.engine?.schedulerDiagnostics?.averageQueueDepth ?? 0} />
        <EngineMetric label="Worker utilization / no-op" value={`${Math.round((monitoring.engine?.schedulerDiagnostics?.averageWorkerUtilization ?? 0) * 100)}% / ${monitoring.engine?.schedulerDiagnostics?.dispatchNoopCount ?? 0}`} />
        <EngineMetric label="Deadline misses" value={monitoring.engine?.schedulerDiagnostics?.deadlineMissCount ?? 0} />
        <EngineMetric label="Identity progress" value={`${monitoring.engine?.schedulerDiagnostics?.identityProgress.completed ?? 0}/${monitoring.engine?.schedulerDiagnostics?.identityProgress.total ?? 0}`} />
        <EngineMetric label="HTTP active / peak / queued" value={`${monitoring.engine?.httpDiagnostics?.active ?? 0} / ${monitoring.engine?.httpDiagnostics?.peak ?? 0} / ${monitoring.engine?.httpDiagnostics?.queued ?? 0}`} />
        <EngineMetric label="HTTP completed" value={monitoring.engine?.httpDiagnostics?.completed ?? 0} />
        <EngineMetric label="HTTP wait / utilization" value={`${monitoring.engine?.httpDiagnostics?.averageSemaphoreWaitMs ?? 0}ms / ${Math.round((monitoring.engine?.httpDiagnostics?.averageUtilization ?? 0) * 100)}%`} />
        <EngineMetric label="Endpoint latency" value={`${monitoring.engine?.httpDiagnostics?.averageEndpointLatencyMs ?? '—'}ms`} />
        <EngineMetric label="Process RSS" value={`${Math.round((monitoring.engine?.processDiagnostics?.rssBytes ?? 0) / 1024 / 1024)} MiB`} />
      </div>
      {monitoring.engine?.fleet?.length ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {monitoring.engine.fleet.map((fleet) => (
            <div key={fleet.site} className="rounded border p-3 text-xs">
              <p className="font-semibold">{fleet.site} TITAN Fleet</p>
              <p className="mt-1 text-muted-foreground">Total/approved/enabled/monitored: {fleet.total}/{fleet.approved}/{fleet.enabled}/{fleet.monitored}</p>
              <p className="mt-1 text-muted-foreground">Active/idle/unknown: {fleet.active}/{fleet.idle}/{fleet.workloadUnknown}</p>
              <p className="mt-1 text-muted-foreground">Reachable/unreachable/unknown: {fleet.reachable}/{fleet.unreachable}/{fleet.reachabilityUnknown}</p>
              <p className="mt-1 text-muted-foreground">Authentication failures: {fleet.authFailures}</p>
            </div>
          ))}
        </div>
      ) : null}
      {monitoring.engine?.taskDiagnostics?.length ? (
        <div className="mt-3 overflow-x-auto rounded border">
          <table className="w-full min-w-[900px] text-left text-[11px]">
            <thead className="bg-muted/40"><tr>
              <th className="p-2">Device</th><th className="p-2">Capability</th><th className="p-2">Mode</th><th className="p-2">Requests / skipped</th><th className="p-2">Latency / delay / effective</th><th className="p-2">Coalesced</th><th className="p-2">Next execution</th><th className="p-2">State</th>
            </tr></thead>
            <tbody>
              {monitoring.engine.taskDiagnostics.map((task) => (
                <tr key={task.id} className="border-t">
                  <td className="p-2 font-mono">{task.deviceId}</td>
                  <td className="p-2">{task.capability}</td>
                  <td className="p-2 capitalize">{task.collectionMode}</td>
                  <td className="p-2">{task.requestCount} / {task.skippedCount}</td>
                  <td className="p-2">{task.lastLatencyMs ?? '—'} / {task.scheduleDelayMs} / {task.effectiveIntervalMs ?? '—'} ms</td>
                  <td className="p-2">{task.coalescedCycleCount}</td>
                  <td className="p-2">{new Date(task.nextRunAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</td>
                  <td className="p-2">{task.active ? 'running' : task.backoffActive ? 'backoff' : task.collectionMode !== 'active' && (task.capability === 'alarms' || task.capability === 'input-output') ? `skipped (${task.collectionMode})` : 'scheduled'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {monitoring.engine?.skippedTasks && Object.keys(monitoring.engine.skippedTasks).length > 0 ? (
        <p className="mt-2 text-[11px] text-muted-foreground">
          Not dispatched: {Object.entries(monitoring.engine.skippedTasks).map(([reason, count]) => `${reason}=${count}`).join(' · ')}
        </p>
      ) : null}
    </section>
  );
}

function EngineMetric({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded border p-3"><p className="text-muted-foreground">{label}</p><b className="mt-1 block">{value}</b></div>;
}
