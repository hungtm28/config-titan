import 'server-only';

import { readFile, stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import type { DeviceInventoryEntry } from '@/modules/device-inventory/domain/models';
import { loadDeviceInventory } from '@/modules/device-inventory/server/inventory-loader';
import { parseTitanLiveMonitoringConfiguration } from '@/modules/monitoring-core/adapters/titan-live/multi-device-configuration';
import { RealReadOnlyTitanConfigurationProvider } from '../adapters/titan-live-read/provider';
import {
  sanitizeTitanDevices,
  syntheticTitanJobConfiguration,
  syntheticTitanJobs,
} from '../application/synthetic-provider';
import { titanReadMode } from '../domain/read-contract';
import type { TitanConfigurationReadProvider } from '../ports/read-provider';

class SyntheticTitanConfigurationReadProvider implements TitanConfigurationReadProvider {
  readonly mode = 'synthetic' as const;

  listDevices(inventory: readonly DeviceInventoryEntry[]) {
    return sanitizeTitanDevices([...inventory]);
  }

  async listJobs(device: DeviceInventoryEntry) {
    return syntheticTitanJobs(device.id);
  }

  async getJob(device: DeviceInventoryEntry, uid: string) {
    const job = syntheticTitanJobConfiguration(device.id, uid);
    if (!job) throw new Error('TITAN_READ_JOB_NOT_FOUND');
    return job;
  }
}

export async function configurationReadProvider(
  fetcher: typeof fetch = fetch,
): Promise<{
  provider: TitanConfigurationReadProvider;
  inventory: readonly DeviceInventoryEntry[];
}> {
  const inventory = await loadDeviceInventory();
  if (!inventory.configured) throw new Error('TITAN_READ_NOT_CONFIGURED');
  const mode = titanReadMode();
  if (mode === 'synthetic') {
    return {
      provider: new SyntheticTitanConfigurationReadProvider(),
      inventory: inventory.document.devices,
    };
  }

  const configuration = await realReadRegistrationConfiguration(inventory.document.devices);
  if (!configuration) throw new Error('TITAN_READ_MODE_INVALID');
  return {
    provider: new RealReadOnlyTitanConfigurationProvider(
      configuration.registration,
      configuration.supportedVersions,
      fetcher,
    ),
    inventory: inventory.document.devices,
  };
}

export async function realReadRegistrationConfiguration(
  inventory: readonly DeviceInventoryEntry[],
) {
  const mode = titanReadMode();
  if (mode !== 'real-read-only') return null;
  const registrationPath = process.env.HEADEND_TITAN_LIVE_CONFIG_PATH;
  if (!registrationPath) throw new Error('TITAN_READ_NOT_CONFIGURED');
  const path = resolve(registrationPath);
  const publicRoot = `${resolve(process.cwd(), 'public')}${sep}`;
  if (path === resolve(process.cwd(), 'public') || path.startsWith(publicRoot)) {
    throw new Error('TITAN_READ_DEVICE_IDENTITY_MISMATCH');
  }
  const info = await stat(path);
  if (!info.isFile() || info.size > 1024 * 1024) throw new Error('TITAN_READ_NOT_CONFIGURED');
  const registration = parseTitanLiveMonitoringConfiguration(
    await readFile(path, 'utf8'),
    inventory,
    process.env,
  );
  if (registration.devices.length === 0) throw new Error('TITAN_READ_NOT_CONFIGURED');
  const supportedVersions = new Set(
    (process.env.HEADEND_TITAN_CONFIGURATION_SUPPORTED_SOFTWARE_VERSIONS ?? '')
      .split(',')
      .map((version) => version.trim())
      .filter(Boolean),
  );
  if (supportedVersions.size === 0) throw new Error('TITAN_READ_VERSION_UNSUPPORTED');
  return { registration: registration.devices, supportedVersions };
}

