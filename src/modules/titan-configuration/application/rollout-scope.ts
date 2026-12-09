import type { DeviceInventoryEntry } from '@/modules/device-inventory/domain/models';

export function resolveImportRolloutScope(
  inventory: readonly DeviceInventoryEntry[],
  allowedDeviceIds: readonly string[],
) {
  const allowed = [...new Set(allowedDeviceIds.map((id) => id.trim()).filter(Boolean))];
  if (allowed.length === 0) throw new Error('TITAN_IMPORT_ALLOWLIST_INVALID');
  const byId = new Map(inventory.map((device) => [device.id, device]));
  const invalidIds = allowed.filter((id) => {
    const device = byId.get(id);
    return !device
      || device.productFamily !== 'TITAN Live'
      || !device.capabilities.includes('jobs');
  });
  if (invalidIds.length > 0) throw new Error('TITAN_IMPORT_SCOPE_NOT_REGISTERED');
  return new Set(allowed);
}
