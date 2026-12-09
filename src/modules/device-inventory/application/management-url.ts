import type { DeviceInventoryEntry } from '../domain/models';

export function managementUrl(device: DeviceInventoryEntry): string | undefined {
  if (!device.managementAddress) return undefined;
  const candidate = device.managementUrl
    ?? buildDefaultUrl(device);
  if (!candidate) return undefined;
  try {
    const url = new URL(candidate);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return undefined;
    if (url.hostname !== device.managementAddress) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

function buildDefaultUrl(device: DeviceInventoryEntry) {
  const protocol = device.managementProtocol
    ?? (device.productFamily === 'NEA-Live' ? 'https' : 'http');
  const port = device.managementPort
    ?? (device.productFamily === 'NEA-Live' ? 8443 : undefined);
  const path = device.managementPath
    ?? (device.productFamily === 'NEA-Live' ? '/admin/ott_live.php' : '');
  return `${protocol}://${device.managementAddress}${port ? `:${port}` : ''}${path}`;
}
