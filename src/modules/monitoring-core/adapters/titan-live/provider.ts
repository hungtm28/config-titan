import 'server-only';

import type { MonitoringCapabilityGroup } from '../../domain/models';
import type { MonitoringProvider } from '../../ports/provider';
import type { TitanLiveDeviceConfiguration } from './configuration';
import { normalizeTitanObservation } from './normalization';
import { TitanLiveHttpTransport } from './transport';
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
  private readonly transport: TitanLiveHttpTransport;

  constructor(
    private readonly device: TitanLiveDeviceConfiguration,
    fetcher: typeof fetch = fetch,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.transport = new TitanLiveHttpTransport(device, fetcher);
  }

  async observe(input: { deviceId: string; capability: MonitoringCapabilityGroup; signal?: AbortSignal }) {
    if (input.deviceId !== this.device.deviceId) throw new Error('PROVIDER_DEVICE_NOT_ALLOWED');
    const observedAt = this.now().toISOString();
    switch (input.capability) {
      case 'identity': {
        const version = await this.transport.get('/api/v1/system/information/version', titanVersionSchema, input.signal);
        return normalizeTitanObservation(input.capability, { deviceId: input.deviceId, observedAt, version });
      }
      case 'reachability': {
        const system = await this.transport.get('/api/v1/system/information/status', titanSystemStatusSchema, input.signal);
        return normalizeTitanObservation(input.capability, { deviceId: input.deviceId, observedAt, system });
      }
      case 'resources': {
        const cpu = await this.transport.get('/api/v1/system/information/cpu', titanCpuSchema, input.signal);
        const memory = await this.transport.get('/api/v1/system/information/memory', titanMemorySchema, input.signal);
        return normalizeTitanObservation(input.capability, { deviceId: input.deviceId, observedAt, cpu, memory });
      }
      case 'jobs': {
        const services = await this.transport.get('/api/v1/servicesmngt/services?lite=1', titanServicesSchema, input.signal);
        const states = await this.transport.get('/api/v1/servicesmngt/services/state', titanServiceStatesSchema, input.signal);
        const monitoring = await this.transport.get('/api/v1/servicesmngt/services/state/monitoring', titanServiceMonitoringSchema, input.signal);
        return normalizeTitanObservation(input.capability, { deviceId: input.deviceId, observedAt, services, states, monitoring });
      }
      case 'input-output': {
        const states = await this.transport.get('/api/v1/servicesmngt/services/state', titanServiceStatesSchema, input.signal);
        return normalizeTitanObservation(input.capability, { deviceId: input.deviceId, observedAt, states });
      }
      case 'alarms': {
        const alarms = await this.transport.get('/api/v1/alarmsmngt/alarms?opened=1', titanAlarmsSchema, input.signal);
        const alarmCount = await this.transport.get('/api/v1/alarmsmngt/alarms/nbopened', titanAlarmCountSchema, input.signal);
        return normalizeTitanObservation(input.capability, { deviceId: input.deviceId, observedAt, alarms, alarmCount });
      }
      default:
        return normalizeTitanObservation(input.capability, {
          deviceId: input.deviceId,
          observedAt,
        });
    }
  }
}
