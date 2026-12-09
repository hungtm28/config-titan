import type { DeviceInventoryEntry } from '@/modules/device-inventory/domain/models';

export function titanImportInventoryReport(
  inventory: readonly DeviceInventoryEntry[],
  approvedDeviceIds: ReadonlySet<string>,
  supportedVersions: ReadonlySet<string>,
) {
  return inventory
    .filter((device) =>
      device.productFamily === 'TITAN Live'
      && device.capabilities.includes('jobs'),
    )
    .map((device) => ({
      deviceId: device.id,
      site: device.site,
      softwareVersion: device.softwareVersion,
      importEligibility: approvedDeviceIds.has(device.id) ? 'eligible' : 'not-approved',
      authorization: approvedDeviceIds.has(device.id) ? 'explicit-allowlist' : 'none',
      compatibility: device.softwareVersion
        ? supportedVersions.has(device.softwareVersion)
          ? 'approved-version'
          : 'version-not-approved'
        : 'unknown',
    }))
    .sort((left, right) =>
      left.site.localeCompare(right.site) || left.deviceId.localeCompare(right.deviceId),
    );
}
