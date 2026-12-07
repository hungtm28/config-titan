import type { DeviceObservation, MonitoringCapabilityGroup } from '../domain/models';
import type { MonitoringProvider } from '../ports/provider';

export class FakeMonitoringProvider implements MonitoringProvider {
  readonly supportedCapabilities: ReadonlySet<MonitoringCapabilityGroup>;
  constructor(
    readonly id = 'fake-provider',
    private readonly observeValue: (input: { deviceId: string; capability: MonitoringCapabilityGroup; signal?: AbortSignal }) => Promise<DeviceObservation> | DeviceObservation,
    capabilities: MonitoringCapabilityGroup[] = ['reachability', 'resources', 'jobs', 'channels', 'alarms', 'identity', 'input-output', 'redundancy'],
  ) {
    this.supportedCapabilities = new Set(capabilities);
  }

  async observe(input: { deviceId: string; capability: MonitoringCapabilityGroup; signal?: AbortSignal }) {
    return await this.observeValue(input);
  }
}
