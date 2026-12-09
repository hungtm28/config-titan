import 'server-only';

import { loadDeviceInventory } from '../../device-inventory/server/inventory-loader';
import { resolveDeviceCandidate } from '../../device-inventory/application/resolver';
import { driveSyncManager } from '../../live-event-topology/server/drive-sync-manager';
import { buildMonitoringPolicies, defaultIntervals, type ActiveDeviceAllocation } from '../application/policy';
import { PollingScheduler } from '../application/scheduler';
import { MonitoringStateCache } from '../application/state-cache';
import { titanLiveConfiguration } from '../adapters/titan-live/configuration';
import { validatedConcurrency } from '../adapters/titan-live/configuration';
import { TitanLiveMonitoringProvider } from '../adapters/titan-live/provider';
import { readFile, stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { parseTitanLiveMonitoringConfiguration, type TitanLiveRegistration } from '../adapters/titan-live/multi-device-configuration';

export class MonitoringRuntime {
  private scheduler: PollingScheduler | undefined;
  private startedAt: string | null = null;
  private providerCount = 0;
  private providerConfigurationReason: string = 'disabled';
  private titanRegistration: TitanLiveRegistration | null = null;

  async refreshPolicies() {
    const inventoryResult = await loadDeviceInventory();
    if (!inventoryResult.configured) {
      this.scheduler?.stop();
      this.scheduler = undefined;
      this.providerInstance = null;
      this.startedAt = null;
      this.providerConfigurationReason = `inventory-${inventoryResult.reason}`;
      return { configured: false as const, reason: inventoryResult.reason };
    }
    this.lastInventoryDevices = [...inventoryResult.document.devices];
    const snapshot = driveSyncManager().getSnapshot();
    let lifecycle = new Map<string, 'active' | 'ended' | 'deleted'>();
    if (process.env.HEADEND_WORKSPACE_STATE_DIR) {
      const { sharedWorkspaceService } = await import('../../shared-workspace/server/runtime');
      const state = await sharedWorkspaceService().read();
      lifecycle = new Map(state.lifecycle.map((entry) => [entry.eventId, entry.status]));
    }
    const active: ActiveDeviceAllocation[] = (snapshot?.events ?? [])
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
    const concurrency = validatedConcurrency(process.env);
    if (concurrency.reason) {
      this.providerConfigurationReason = `capacity-${concurrency.reason}`;
    }
    const registrationPath = process.env.HEADEND_TITAN_LIVE_CONFIG_PATH;
    const titanDevice = inventoryResult.document.devices.find((device) => device.id === 'hn-transcoder-191');
    const legacy = this.titanConfiguration(titanDevice?.managementAddress);
    let registration: TitanLiveRegistration | null = null;
    if (registrationPath) {
      try {
        const path = resolve(registrationPath);
        const publicRoot = `${resolve(process.cwd(), 'public')}${sep}`;
        if (path === resolve(process.cwd(), 'public') || path.startsWith(publicRoot)) {
          throw new Error('TITAN_LIVE_CONFIG_PUBLIC_PATH');
        }
        const info = await stat(path);
        if (!info.isFile() || info.size > 1024 * 1024) throw new Error('TITAN_LIVE_CONFIG_INVALID_FILE');
        registration = parseTitanLiveMonitoringConfiguration(
          await readFile(path, 'utf8'),
          inventoryResult.document.devices,
          process.env,
        );
        this.titanRegistration = registration;
        this.providerConfigurationReason = registration.devices.length > 0
          ? 'configured'
          : `multi-device-none-valid:${registration.rejected.map((item) => item.reason).sort().join(',')}`;
      } catch (error) {
        this.titanRegistration = null;
        this.scheduler?.stop();
        this.scheduler = undefined;
        this.providerInstance = null;
        this.startedAt = null;
        this.providerConfigurationReason = sanitizedConfigurationError(error);
      }
    } else if (!titanDevice) {
      this.providerConfigurationReason = 'inventory-device-missing';
    } else if (!legacy.configured) {
      this.providerConfigurationReason = legacy.reason;
    } else {
      this.providerConfigurationReason = 'configured';
      if (titanDevice.productFamily !== 'TITAN Live') this.providerConfigurationReason = 'inventory-product-family-invalid';
      if (!titanDevice.monitoringEnabled) this.providerConfigurationReason = 'inventory-monitoring-disabled';
      if (titanDevice.monitoringScope === 'disabled' || titanDevice.monitoringScope === 'physical-only') this.providerConfigurationReason = 'inventory-monitoring-scope-invalid';
      if (!titanDevice.managementAddress) this.providerConfigurationReason = 'inventory-management-address-missing';
    }
    this.legacyDeviceId = !registrationPath && legacy.configured ? legacy.device.deviceId : null;
    if (this.providerConfigurationReason === 'configured' && concurrency.reason) {
      this.providerConfigurationReason = `capacity-${concurrency.reason}`;
    }
    if (this.providerConfigurationReason === 'configured' && !registration && concurrency.task !== 1) {
      this.providerConfigurationReason = 'capacity-legacy-single-device';
    }
    const deviceConfigurations = registration?.devices ?? (legacy.configured ? [legacy.device] : []);
    const providers = this.providerConfigurationReason === 'configured'
      ? this.getOrCreateProviders(deviceConfigurations)
      : new Map<string, TitanLiveMonitoringProvider>();
    this.providerCount = providers.size;
    const configuredIds = new Set(registration?.validDeviceIds ?? (legacy.configured ? [legacy.device.deviceId] : []));
    const policies = buildMonitoringPolicies(inventoryResult.document.devices, active, intervals).map((policy) =>
      configuredIds.has(policy.deviceId) && this.providerConfigurationReason === 'configured'
        ? { ...policy, providerId: 'titan-live' }
        : policy,
    );
    this.scheduler ??= new PollingScheduler(providers, new MonitoringStateCache(), {
      now: () => Date.now(),
      concurrency: providers.has('titan-live')
        ? (devicesRequireLegacyConcurrency(registration) ? 1 : concurrency.task)
        : 1,
      timeoutMs: numberEnv('HEADEND_MONITORING_TIMEOUT_MS', 10_000),
      maxRetries: numberEnv('HEADEND_MONITORING_MAX_RETRIES', 3),
      baseBackoffMs: numberEnv('HEADEND_MONITORING_BASE_BACKOFF_MS', 1_000),
      maxBackoffMs: numberEnv('HEADEND_MONITORING_MAX_BACKOFF_MS', 300_000),
      jitter: () => Math.random(),
    });
    this.scheduler.replaceProviders(providers);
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
      providerCount: this.providerCount,
      providerConfigurationReason: this.providerConfigurationReason,
      taskCount: this.scheduler?.plannedTasks() ?? 0,
      executableTaskCount: this.scheduler?.taskCount() ?? 0,
      skippedTasks: this.scheduler?.skippedTaskSummary() ?? {},
      taskDiagnostics: this.scheduler?.diagnostics() ?? [],
      schedulerDiagnostics: this.scheduler?.schedulerDiagnostics() ?? null,
      httpDiagnostics: this.providerInstance ? {
        ...this.providerInstance.httpDiagnostics(),
        requestCount: this.providerInstance.requestCount(),
        requestRatePerMinute: this.startedAt
          ? Number((this.providerInstance.requestCount() / Math.max(1, (Date.now() - Date.parse(this.startedAt)) / 60_000)).toFixed(2))
          : 0,
      } : null,
      processDiagnostics: process.cpuUsage ? {
        cpuUserMicros: process.cpuUsage().user,
        cpuSystemMicros: process.cpuUsage().system,
        rssBytes: process.memoryUsage().rss,
      } : null,
      titanRegistration: this.titanRegistration ? {
        totals: this.titanRegistration.totals,
        rejected: this.titanRegistration.rejected,
      } : null,
      policies: policy.configured ? {
        continuous: policy.continuous,
        eventDriven: policy.eventDriven,
        notMonitored: policy.notMonitored,
      } : null,
      state: this.scheduler?.cache.projection() ?? [],
      fleet: fleetSummary(
        policy.configured ? this.lastInventoryDevices : [],
        this.scheduler?.cache.projection() ?? [],
        new Set(this.titanRegistration?.validDeviceIds ?? (this.legacyDeviceId ? [this.legacyDeviceId] : [])),
      ),
    };
  }

  startWithFakeProviders() {
    if (!this.scheduler || process.env.HEADEND_MONITORING_REAL_POLLING_ENABLED === '1') return;
    this.startedAt = new Date().toISOString();
  }

  async startConfiguredPolling() {
    if (process.env.HEADEND_MONITORING_REAL_POLLING_ENABLED !== '1') return false;
    await this.refreshPolicies();
    if (!this.scheduler || this.providerCount !== 1) {
      throw new Error(`MONITORING_REAL_PROVIDER_NOT_CONFIGURED:${this.providerConfigurationReason}`);
    }
    this.scheduler.start();
    this.startedAt = new Date().toISOString();
    return true;
  }

  private titanConfiguration(expectedManagementAddress?: string | null) {
    return titanLiveConfiguration(process.env, expectedManagementAddress);
  }

  private getOrCreateProviders(devices: import('../adapters/titan-live/configuration').TitanLiveDeviceConfiguration[]) {
    if (!devices.length) return new Map<string, TitanLiveMonitoringProvider>();
    const fingerprint = createHash('sha256').update(devices
      .map((device) => `${device.deviceId}\0${device.baseUrl}\0${device.username}\0${device.password}\0${device.timeoutMs}`)
      .sort()
      .join('\n')).digest('hex');
    if (!this.providerInstance || this.providerFingerprint !== fingerprint) {
      this.providerInstance = new TitanLiveMonitoringProvider(
        devices,
        fetch,
        () => new Date(),
        validatedConcurrency(process.env).http,
      );
      this.providerFingerprint = fingerprint;
    }
    return new Map([['titan-live', this.providerInstance] as const]);
  }

  private providerInstance: TitanLiveMonitoringProvider | null = null;
  private providerFingerprint: string | null = null;
  private lastInventoryDevices: import('../../device-inventory/domain/models').DeviceInventoryEntry[] = [];
  private legacyDeviceId: string | null = null;

  stop() {
    this.scheduler?.stop();
    this.startedAt = null;
  }
}

function numberEnv(name: string, fallback: number) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function devicesRequireLegacyConcurrency(registration: TitanLiveRegistration | null) {
  return registration === null;
}

function sanitizedConfigurationError(error: unknown) {
  if (!(error instanceof Error)) return 'multi-device-configuration-invalid';
  if (error.message === 'TITAN_LIVE_CONFIG_PUBLIC_PATH') return 'multi-device-config-public-path';
  if (error.message === 'TITAN_LIVE_CONFIG_INVALID_FILE') return 'multi-device-config-invalid-file';
  if (error.message === 'TITAN_LIVE_CONFIG_INVALID') return 'multi-device-config-schema-invalid';
  if (/ENOENT|no such file/i.test(error.message)) return 'multi-device-config-not-found';
  return 'multi-device-configuration-invalid';
}

function fleetSummary(
  inventory: readonly import('../../device-inventory/domain/models').DeviceInventoryEntry[],
  states: ReturnType<MonitoringStateCache['projection']>,
  approvedIds: ReadonlySet<string>,
) {
  const titan = inventory.filter((device) => device.productFamily === 'TITAN Live');
  return ['HN', 'HCM'].map((site) => {
    const devices = titan.filter((device) => device.site === site);
    const deviceIds = new Set(devices.map((device) => device.id));
    const siteStates = states.filter((state) => deviceIds.has(state.deviceId));
    return {
      site,
      total: devices.length,
      approved: devices.filter((device) => approvedIds.has(device.id)).length,
      enabled: devices.filter((device) => approvedIds.has(device.id)).length,
      monitored: siteStates.filter((state) => state.monitoringStatus === 'enabled').length,
      active: siteStates.filter((state) => state.workload === 'active').length,
      idle: siteStates.filter((state) => state.workload === 'idle').length,
      workloadUnknown: siteStates.filter((state) => state.workload === 'unknown').length,
      reachable: siteStates.filter((state) => state.reachability === 'reachable').length,
      unreachable: siteStates.filter((state) => state.reachability === 'unreachable').length,
      reachabilityUnknown: siteStates.filter((state) => state.reachability === 'unknown').length,
      authFailures: siteStates.reduce((total, state) => total + Object.values(state.capabilities).filter((item) => item.errorKind === 'auth').length, 0),
    };
  });
}

const globalRuntime = globalThis as typeof globalThis & { __headendMonitoringRuntime?: MonitoringRuntime };

export function monitoringRuntime() {
  globalRuntime.__headendMonitoringRuntime ??= new MonitoringRuntime();
  return globalRuntime.__headendMonitoringRuntime;
}
