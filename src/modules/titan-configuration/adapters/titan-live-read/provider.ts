import type { DeviceInventoryEntry } from '@/modules/device-inventory/domain/models';
import type { TitanLiveDeviceConfiguration } from '@/modules/monitoring-core/adapters/titan-live/configuration';
import type { TitanConfigurationReadProvider } from '../../ports/read-provider';
import { sanitizeTitanDevices } from '../../application/synthetic-provider';
import { TITAN_CONFIGURATION_PATHS } from '../../domain/read-contract';
import { TitanConfigurationReadTransport } from './transport';
import {
  titanCompleteServiceSchema,
  titanConfigurationVersionSchema,
  titanServiceListSchema,
  titanServiceStateListSchema,
} from './schemas';

type RealReadRegistration = Map<string, TitanLiveDeviceConfiguration>;

export class RealReadOnlyTitanConfigurationProvider implements TitanConfigurationReadProvider {
  readonly mode = 'real-read-only' as const;
  private readonly registrations: RealReadRegistration;

  constructor(
    registrations: TitanLiveDeviceConfiguration[],
    private readonly supportedVersions: ReadonlySet<string>,
    private readonly fetcher: typeof fetch = fetch,
  ) {
    this.registrations = new Map(registrations.map((device) => [device.deviceId, device]));
  }

  listDevices(inventory: readonly DeviceInventoryEntry[]) {
    return sanitizeTitanDevices(
      inventory.filter((device) => this.registrations.has(device.id)) as DeviceInventoryEntry[],
    );
  }

  async listJobs(device: DeviceInventoryEntry) {
    const transport = this.transport(device);
    await this.verifyCompatibility(device, transport);
    const [services, states] = await Promise.all([
      transport.get(TITAN_CONFIGURATION_PATHS.jobs, titanServiceListSchema),
      transport.get(TITAN_CONFIGURATION_PATHS.jobStates, titanServiceStateListSchema),
    ]);
    const stateByUid = new Map(states.map((state) => [state.UID, state.ServiceState.State]));
    return services.map((service) => ({
      uid: service.UID,
      name: service.Name ?? service.UID,
      state: stateByUid.get(service.UID) === 'Encoding' ? 'Running' as const : 'Stopped' as const,
    }));
  }

  async getJob(device: DeviceInventoryEntry, uid: string) {
    const transport = this.transport(device);
    await this.verifyCompatibility(device, transport);
    const service = await transport.get(
      TITAN_CONFIGURATION_PATHS.job(uid),
      titanCompleteServiceSchema,
    );
    if (service.UID !== uid) throw new Error('TITAN_READ_JOB_UID_MISMATCH');
    const template = service.Device.Template;
    if (!template || Object.keys(template).length === 0) {
      throw new Error('TITAN_READ_TEMPLATE_INCOMPLETE');
    }
    return {
      uid,
      name: service.Name ?? uid,
      value: [service],
    };
  }

  private async verifyCompatibility(
    device: DeviceInventoryEntry,
    transport: TitanConfigurationReadTransport,
  ) {
    const version = await transport.get(
      TITAN_CONFIGURATION_PATHS.version,
      titanConfigurationVersionSchema,
    );
    if (this.supportedVersions.size === 0 || !this.supportedVersions.has(version.version)) {
      throw new Error('TITAN_READ_VERSION_UNSUPPORTED');
    }
    if (device.softwareVersion && device.softwareVersion !== version.version) {
      throw new Error('TITAN_READ_DEVICE_IDENTITY_MISMATCH');
    }
  }

  private transport(device: DeviceInventoryEntry) {
    const registration = this.registrations.get(device.id);
    if (!registration) throw new Error('TITAN_READ_DEVICE_NOT_ALLOWED');
    if (
      device.productFamily !== 'TITAN Live'
      || !device.managementAddress
      || new URL(registration.baseUrl).hostname !== device.managementAddress
    ) {
      throw new Error('TITAN_READ_DEVICE_IDENTITY_MISMATCH');
    }
    return new TitanConfigurationReadTransport(registration, this.fetcher);
  }
}
