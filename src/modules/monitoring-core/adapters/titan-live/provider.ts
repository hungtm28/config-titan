import 'server-only';

import type { MonitoringCapabilityGroup } from '../../domain/models';
import type { MonitoringProvider } from '../../ports/provider';
import type { TitanLiveDeviceConfiguration } from './configuration';
import { normalizeTitanObservation } from './normalization';
import { TitanLiveHttpTransport } from './transport';
import { HttpRequestBudget } from './http-budget';
import {
  titanAlarmsSchema,
  titanAlarmCountSchema,
  titanCpuSchema,
  titanMemorySchema,
  titanServiceMonitoringSchema,
  titanServicesSchema,
  titanServiceStatesSchema,
  titanSystemStatusSchema,
  titanVersionSchema,
} from './validators';

export class TitanLiveMonitoringProvider implements MonitoringProvider {
  readonly id = 'titan-live';
  readonly supportedCapabilities = new Set<MonitoringCapabilityGroup>([
    'identity', 'reachability', 'resources', 'jobs', 'alarms', 'input-output',
  ]);
  private readonly devices = new Map<string, {
    transport: TitanLiveHttpTransport;
    servicesCache?: { value: unknown; expiresAt: number };
    stateCache?: { value: unknown; expiresAt: number; promise?: Promise<unknown> };
  }>();
  private readonly httpBudget: HttpRequestBudget;

  constructor(
    device: TitanLiveDeviceConfiguration | readonly TitanLiveDeviceConfiguration[],
    fetcher: typeof fetch = fetch,
    private readonly now: () => Date = () => new Date(),
    httpLimit = 1,
  ) {
    const budget = new HttpRequestBudget(httpLimit);
    this.httpBudget = budget;
    for (const item of Array.isArray(device) ? device : [device]) {
      if (this.devices.has(item.deviceId)) throw new Error('PROVIDER_DEVICE_DUPLICATE');
      this.devices.set(item.deviceId, { transport: new TitanLiveHttpTransport(item, fetcher, budget) });
    }
  }

  async observe(input: { deviceId: string; capability: MonitoringCapabilityGroup; signal?: AbortSignal }) {
    const device = this.devices.get(input.deviceId);
    if (!device) throw new Error('PROVIDER_DEVICE_NOT_ALLOWED');
    const { transport } = device;
    const observedAt = this.now().toISOString();
    switch (input.capability) {
      case 'identity': {
        const version = await transport.get('/api/v1/system/information/version', titanVersionSchema, input.signal);
        return normalizeTitanObservation(input.capability, { deviceId: input.deviceId, observedAt, version });
      }
      case 'reachability': {
        const system = await transport.get('/api/v1/system/information/status', titanSystemStatusSchema, input.signal);
        return normalizeTitanObservation(input.capability, { deviceId: input.deviceId, observedAt, system });
      }
      case 'resources': {
        const [cpu, memory] = await Promise.all([
          transport.get('/api/v1/system/information/cpu', titanCpuSchema, input.signal),
          transport.get('/api/v1/system/information/memory', titanMemorySchema, input.signal),
        ]);
        return normalizeTitanObservation(input.capability, { deviceId: input.deviceId, observedAt, cpu, memory });
      }
      case 'jobs': {
        let [services, states, monitoring] = await Promise.all([
          this.services(input.deviceId, input.signal),
          this.serviceStates(input.deviceId, input.signal),
          transport.get('/api/v1/servicesmngt/services/state/monitoring', titanServiceMonitoringSchema, input.signal),
        ]);
        const configuredIds = new Set(services.map((service) => service.UID));
        if (states.some((state) => !configuredIds.has(state.UID))) {
          device.servicesCache = undefined;
          services = await this.services(input.deviceId, input.signal);
        }
        return normalizeTitanObservation(input.capability, { deviceId: input.deviceId, observedAt, services, states, monitoring });
      }
      case 'input-output': {
        const states = await this.serviceStates(input.deviceId, input.signal);
        return normalizeTitanObservation(input.capability, { deviceId: input.deviceId, observedAt, states });
      }
      case 'alarms': {
        const [alarms, alarmCount] = await Promise.all([
          transport.get('/api/v1/alarmsmngt/alarms?opened=1', titanAlarmsSchema, input.signal),
          transport.get('/api/v1/alarmsmngt/alarms/nbopened', titanAlarmCountSchema, input.signal),
        ]);
        return normalizeTitanObservation(input.capability, { deviceId: input.deviceId, observedAt, alarms, alarmCount });
      }
      default:
        return normalizeTitanObservation(input.capability, {
          deviceId: input.deviceId,
          observedAt,
        });
    }
  }

  requestCount(deviceId?: string) {
    if (deviceId) return this.devices.get(deviceId)?.transport.requestCount() ?? 0;
    return [...this.devices.values()].reduce((total, item) => total + item.transport.requestCount(), 0);
  }

  httpDiagnostics() {
    const transports = [...this.devices.values()].map((device) => device.transport.endpointLatencyDiagnostics());
    const averages = transports.flatMap((item) => item.averageEndpointLatencyMs === null ? [] : [item.averageEndpointLatencyMs]);
    return {
      ...this.httpBudget.diagnostics(),
      averageEndpointLatencyMs: averages.length ? Math.round(averages.reduce((sum, value) => sum + value, 0) / averages.length) : null,
    };
  }

  deviceIds() {
    return [...this.devices.keys()].sort();
  }

  private async services(deviceId: string, signal?: AbortSignal) {
    const device = this.devices.get(deviceId);
    if (!device) throw new Error('PROVIDER_DEVICE_NOT_ALLOWED');
    const now = this.now().getTime();
    if (device.servicesCache && device.servicesCache.expiresAt > now) {
      return titanServicesSchema.parse(device.servicesCache.value);
    }
    const value = await device.transport.get('/api/v1/servicesmngt/services?lite=1', titanServicesSchema, signal);
    device.servicesCache = { value, expiresAt: now + 60_000 };
    return value;
  }

  private async serviceStates(deviceId: string, signal?: AbortSignal) {
    const device = this.devices.get(deviceId);
    if (!device) throw new Error('PROVIDER_DEVICE_NOT_ALLOWED');
    const now = this.now().getTime();
    if (device.stateCache && device.stateCache.expiresAt > now) {
      if (device.stateCache.promise) return titanServiceStatesSchema.parse(await device.stateCache.promise);
      return titanServiceStatesSchema.parse(device.stateCache.value);
    }
    const promise = device.transport.get('/api/v1/servicesmngt/services/state', titanServiceStatesSchema, signal);
    device.stateCache = { value: undefined, expiresAt: 0, promise };
    try {
      const value = await promise;
      device.stateCache = { value, expiresAt: now + 1_000 };
      return value;
    } catch (error) {
      device.stateCache = undefined;
      throw error;
    }
  }
}
