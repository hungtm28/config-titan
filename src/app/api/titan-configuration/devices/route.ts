import { NextResponse } from 'next/server';
import { loadDeviceInventory } from '@/modules/device-inventory/server/inventory-loader';
import type { TitanConfigurationDeviceDto } from '@/modules/titan-configuration/domain/deployment';
import { authorizeTitanConfiguration } from '@/modules/titan-configuration/server/internal-access';

export async function GET(request: Request) {
  const access = authorizeTitanConfiguration(request);
  if (!access.ok) return access.response;
  const inventory = await loadDeviceInventory();
  if (!inventory.configured) {
    return NextResponse.json(
      { configured: false, message: inventory.message, devices: [] },
      { status: 503 },
    );
  }
  const devices: TitanConfigurationDeviceDto[] = inventory.document.devices
    .filter((device) =>
      device.productFamily === 'TITAN Live'
      && device.capabilities.includes('jobs'),
    )
    .map((device) => ({
      id: device.id,
      displayName: device.displayName,
      site: device.site,
    }))
    .sort((left, right) =>
      left.site.localeCompare(right.site) || left.displayName.localeCompare(right.displayName),
    );
  return NextResponse.json({
    configured: true,
    source: inventory.document.source,
    devices,
  });
}
