import 'server-only';

import { loadDeviceInventory } from '../../device-inventory/server/inventory-loader';
import { resolveDeviceCandidate } from '../../device-inventory/application/resolver';
import { driveSyncManager } from '../../live-event-topology/server/drive-sync-manager';
import { buildMonitoringPolicies, defaultIntervals, type ActiveDeviceAllocation } from '../application/policy';
import { PollingScheduler } from '../application/scheduler';
import { MonitoringStateCache } from '../application/state-cache';

export class MonitoringRuntime {
  private scheduler: PollingScheduler | undefined;
  private startedAt: string | null = null;

  async refreshPolicies() {
    const inventoryResult = await loadDeviceInventory();
    if (!inventoryResult.configured) return { configured: false as const, reason: inventoryResult.reason };
    const snapshot = driveSyncManager().getSnapshot();
    let lifecycle = new Map<string, 'active' | 'ended' | 'deleted'>();
    if (process.env.HEADEND_WORKSPACE_STATE_DIR) {
      const { sharedWorkspaceService } = await import('../../shared-workspace/server/runtime');
      const state = await sharedWorkspaceService().read();
      lifecycle = new Map(state.lifecycle.map((entry) => [entry.eventId, entry.status]));
    }
    const active: ActiveDeviceAllocation[] = (snapshot?.events ?? [])
      .filter((event) => event.site === 'HN')
      .filter((event) => {
        const status = lifecycle.get(event.id);
        if (status === 'ended' || status === 'deleted') return false;
        const now = Date.now();
        return Date.parse(event.startsAt) <= now && Date.parse(event.endsAt) > now;
      })
      .flatMap((event) => event.allocations.flatMap((allocation) =>
        allocation.deviceCandidates.flatMap((candidate) => {
          const resolution = resolveDeviceCandidate(event, allocation, candidate, inventoryResult.document.devices);
          return resolution.status === 'resolved' && resolution.device
            ? [{
                deviceId: resolution.device.id,
                eventId: event.id,
                status: 'active' as const,
              }]
            : [];
        }),
      ));
    const intervals = {
      ...defaultIntervals,
      reachability: numberEnv('HEADEND_MONITORING_REACHABILITY_MS', defaultIntervals.reachability),
      resources: numberEnv('HEADEND_MONITORING_RESOURCES_MS', defaultIntervals.resources),
      alarms: numberEnv('HEADEND_MONITORING_ALARMS_MS', defaultIntervals.alarms),
      jobs: numberEnv('HEADEND_MONITORING_JOBS_MS', defaultIntervals.jobs),
      channels: numberEnv('HEADEND_MONITORING_CHANNELS_MS', defaultIntervals.channels),
      'input-output': numberEnv('HEADEND_MONITORING_INPUT_OUTPUT_MS', defaultIntervals['input-output']),
      identity: numberEnv('HEADEND_MONITORING_IDENTITY_MS', defaultIntervals.identity),
    };
    const policies = buildMonitoringPolicies(inventoryResult.document.devices, active, intervals);
    this.scheduler ??= new PollingScheduler(new Map(), new MonitoringStateCache(), {
      now: () => Date.now(),
      concurrency: numberEnv('HEADEND_MONITORING_CONCURRENCY', 4),
      timeoutMs: numberEnv('HEADEND_MONITORING_TIMEOUT_MS', 10_000),
      maxRetries: numberEnv('HEADEND_MONITORING_MAX_RETRIES', 3),
      baseBackoffMs: numberEnv('HEADEND_MONITORING_BASE_BACKOFF_MS', 1_000),
      maxBackoffMs: numberEnv('HEADEND_MONITORING_MAX_BACKOFF_MS', 300_000),
      jitter: () => Math.random(),
    });
    this.scheduler.configure(policies);
    return {
      configured: true as const,
      policies,
      continuous: policies.filter((policy) => policy.mode === 'continuous').length,
      eventDriven: policies.filter((policy) => policy.mode === 'event-driven').length,
      notMonitored: policies.filter((policy) => policy.mode === 'not-monitored').length,
      taskCount: this.scheduler.taskCount(),
    };
  }

  async status() {
    const policy = await this.refreshPolicies();
    return {
      realPollingEnabled: process.env.HEADEND_MONITORING_REAL_POLLING_ENABLED === '1',
      running: this.startedAt !== null,
      startedAt: this.startedAt,
      providerCount: 0,
      taskCount: this.scheduler?.taskCount() ?? 0,
      policies: policy.configured ? {
        continuous: policy.continuous,
        eventDriven: policy.eventDriven,
        notMonitored: policy.notMonitored,
      } : null,
      state: this.scheduler?.cache.projection() ?? [],
    };
  }

  startWithFakeProviders() {
    if (!this.scheduler || process.env.HEADEND_MONITORING_REAL_POLLING_ENABLED === '1') return;
    this.startedAt = new Date().toISOString();
  }

  stop() {
    this.scheduler?.stop();
    this.startedAt = null;
  }
}

function numberEnv(name: string, fallback: number) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

const globalRuntime = globalThis as typeof globalThis & { __headendMonitoringRuntime?: MonitoringRuntime };

export function monitoringRuntime() {
  globalRuntime.__headendMonitoringRuntime ??= new MonitoringRuntime();
  return globalRuntime.__headendMonitoringRuntime;
}
