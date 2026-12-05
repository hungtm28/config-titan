import type { DeviceState } from '../domain/models';
import type { DeviceStateProvider } from '../ports/device-state-provider';

export class MockDeviceProvider implements DeviceStateProvider {
  readonly id = 'mock-device-state';

  async getStates(deviceIds: readonly string[]): Promise<DeviceState[]> {
    return deviceIds.map((deviceId) => ({
      deviceId,
      state: 'online',
      observedAt: new Date(0).toISOString(),
      providerId: this.id,
    }));
  }
}
