import type { DeviceState } from '../domain/models';

export interface DeviceStateProvider {
  readonly id: string;
  getStates(deviceIds: readonly string[]): Promise<DeviceState[]>;
}
