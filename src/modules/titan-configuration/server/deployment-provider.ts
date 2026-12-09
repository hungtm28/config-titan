import 'server-only';

import { loadDeviceInventory } from '@/modules/device-inventory/server/inventory-loader';
import { assertTitanWriteCapableRole } from '../domain/preflight-credentials';
import { TitanLiveImportDeploymentProvider } from '../adapters/titan-live-import/provider';
import { realReadRegistrationConfiguration } from './read-provider';
import type { TitanImportDeploymentProvider } from '../ports/deployment-provider';
import { MockDeploymentProvider } from '../adapters/mock-deployment-provider';
import { resolveImportRolloutScope } from '../application/rollout-scope';

export type ImportDeploymentSelection =
  | { mode: 'mock'; provider: MockDeploymentProvider }
  | { mode: 'real-lab'; provider: TitanImportDeploymentProvider };

export async function importDeploymentProvider(fetcher: typeof fetch = fetch): Promise<ImportDeploymentSelection> {
  if (process.env.VERCEL) return { mode: 'mock', provider: new MockDeploymentProvider() };
  if (process.env.HEADEND_TITAN_IMPORT_REAL_WRITE_ENABLED !== '1') {
    return { mode: 'mock', provider: new MockDeploymentProvider() };
  }
  if (process.env.HEADEND_TITAN_IMPORT_LAB_APPROVED !== '1') {
    throw new Error('TITAN_IMPORT_LAB_APPROVAL_MISSING');
  }
  const requestedAllowlist = (process.env.HEADEND_TITAN_IMPORT_ALLOWED_DEVICE_IDS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const inventory = await loadDeviceInventory();
  if (!inventory.configured) throw new Error('TITAN_IMPORT_INVENTORY_UNAVAILABLE');
  const allowlist = resolveImportRolloutScope(
    inventory.document.devices,
    requestedAllowlist,
  );
  const configuration = await realReadRegistrationConfiguration(inventory.document.devices);
  if (!configuration) throw new Error('TITAN_IMPORT_CONFIGURATION_UNAVAILABLE');
  assertTitanWriteCapableRole(process.env.HEADEND_TITAN_IMPORT_CREDENTIAL_ROLE);
  const registrations = configuration.registration
    .filter((item) => allowlist.has(item.deviceId));
  if (!registrations.length) {
    throw new Error('TITAN_IMPORT_DEVICE_APPROVAL_REQUIRED');
  }
  if (
    registrations.length !== allowlist.size
    || registrations.some((item) => !allowlist.has(item.deviceId))
  ) {
    throw new Error('TITAN_IMPORT_ALLOWLIST_INVALID');
  }
  return {
    mode: 'real-lab',
    provider: new TitanLiveImportDeploymentProvider(
      new Map(registrations.map((item) => [item.deviceId, item])),
      fetcher,
    ),
  };
}
