import type { DeviceObservation, MonitoringCapabilityGroup } from '../domain/models';

export interface MonitoringProvider {
  readonly id: string;
  readonly supportedCapabilities: ReadonlySet<MonitoringCapabilityGroup>;
  observe(input: { deviceId: string; capability: MonitoringCapabilityGroup; signal?: AbortSignal }): Promise<DeviceObservation>;
  requestCount?(deviceId?: string): number;
  observeBatch?(input: { deviceIds: string[]; capability: MonitoringCapabilityGroup; signal?: AbortSignal }): Promise<DeviceObservation[]>;
}

export interface ProviderThrottle {
  providerId: string;
  minimumIntervalMs: number;
}
