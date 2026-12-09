import type { DeviceInventoryEntry } from '@/modules/device-inventory/domain/models';

export function validateDeviceInventoryImportScope(
  inventory: readonly DeviceInventoryEntry[],
  allowedDeviceIds: readonly string[],
) {
  const eligible = inventory.filter((device) =>
    device.productFamily === 'TITAN Live'
    && device.capabilities.includes('jobs')
    && (device.site === 'HN' || device.site === 'HCM'),
  );
  const allowed = new Set(allowedDeviceIds);
  const approved = eligible.filter((device) => allowed.has(device.id));
  return {
    hn: eligible.filter((device) => device.site === 'HN').length,
    hcm: eligible.filter((device) => device.site === 'HCM').length,
    total: eligible.length,
    approved: approved.length,
  };
}
