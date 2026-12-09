import type { DeviceInventoryEntry } from '@/modules/device-inventory/domain/models';
import type {
  TitanDeviceSummary,
  TitanJobConfiguration,
  TitanJobSummary,
} from '../domain/models';

export interface TitanConfigurationReadProvider {
  readonly mode: 'synthetic' | 'real-read-only';
  listDevices(inventory: readonly DeviceInventoryEntry[]): TitanDeviceSummary[];
  listJobs(device: DeviceInventoryEntry): Promise<TitanJobSummary[]>;
  getJob(device: DeviceInventoryEntry, uid: string): Promise<TitanJobConfiguration>;
}

