import 'server-only';

import { loadDeviceInventory } from '@/modules/device-inventory/server/inventory-loader';
import { syntheticTitanJobs } from '../application/synthetic-provider';
import { TitanLivePreflightProvider } from '../adapters/titan-live-preflight/provider';
import { titanReadMode } from '../domain/read-contract';
import type { TitanImportPreflightProvider } from '../ports/preflight-provider';
import { realReadRegistrationConfiguration } from './read-provider';
import type { ImportCandidate } from '../domain/deployment';
import type { DeviceInventoryEntry } from '@/modules/device-inventory/domain/models';
import { assertTitanWriteCapableRole } from '../domain/preflight-credentials';

class SyntheticImportPreflightProvider implements TitanImportPreflightProvider {
  readonly mode = 'synthetic' as const;

  async preflight(_device: Parameters<TitanImportPreflightProvider['preflight']>[0], candidate: ImportCandidate) {
    const existingUids = new Set(
      syntheticTitanJobs(candidate.deviceId).map((job) => job.uid),
    );
    if (existingUids.has(candidate.jobUid)) {
      return {
        valid: false as const,
        mode: this.mode,
        code: 'TITAN_PREFLIGHT_JOB_UID_COLLISION',
        message: 'The prepared Service UID already exists in the synthetic destination.',
      };
    }
    return {
      valid: true as const,
      mode: this.mode,
      candidateHash: candidate.configurationHash,
      existingJobNames: [],
      vendorValidated: false,
    };
  }
}

export async function importPreflightProvider(fetcher: typeof fetch = fetch): Promise<{
  provider: TitanImportPreflightProvider;
  inventory: DeviceInventoryEntry[];
}> {
  const inventory = await loadDeviceInventory();
  if (!inventory.configured) throw new Error('TITAN_READ_NOT_CONFIGURED');
  if (titanReadMode() === 'synthetic') {
    return {
      provider: new SyntheticImportPreflightProvider(),
      inventory: inventory.document.devices,
    };
  }
  const configuration = await realReadRegistrationConfiguration(inventory.document.devices);
  if (!configuration) throw new Error('TITAN_READ_MODE_INVALID');
  assertTitanWriteCapableRole(process.env.HEADEND_TITAN_IMPORT_CREDENTIAL_ROLE);
  return {
    provider: new TitanLivePreflightProvider(
      new Map(configuration.registration.map((item) => [item.deviceId, item])),
      configuration.supportedVersions,
      fetcher,
    ),
    inventory: inventory.document.devices,
  };
}

