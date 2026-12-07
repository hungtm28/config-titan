import 'server-only';

import { readFile, stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { syntheticInventory } from '../adapters/synthetic-inventory';
import { validateInventoryDocument } from '../domain/schema';
import type { DeviceInventoryDocument } from '../domain/models';
import { hydrateInventoryAddresses, inventoryConfigurationState } from '../domain/configuration';

export type InventoryLoadResult =
  | { configured: true; document: DeviceInventoryDocument }
  | { configured: false; reason: 'not-configured' | 'invalid-configuration'; message: string };

export async function loadDeviceInventory(): Promise<InventoryLoadResult> {
  const state = inventoryConfigurationState({
    path: process.env.HEADEND_DEVICE_INVENTORY_PATH,
    synthetic: process.env.HEADEND_DEVICE_INVENTORY_SYNTHETIC,
  });
  if (state === 'synthetic') {
    return { configured: true, document: validateInventoryDocument(syntheticInventory()) };
  }
  const configuredPath = process.env.HEADEND_DEVICE_INVENTORY_PATH;
  if (state === 'not-configured' || !configuredPath) {
    return { configured: false, reason: 'not-configured', message: 'Device Inventory is not configured on this server.' };
  }
  try {
    const path = resolve(configuredPath);
    const publicRoot = `${resolve(process.cwd(), 'public')}${sep}`;
    if (path === resolve(process.cwd(), 'public') || path.startsWith(publicRoot)) {
      throw new Error('DEVICE_INVENTORY_PUBLIC_PATH');
    }
    const info = await stat(path);
    if (!info.isFile() || info.size > 1024 * 1024) throw new Error('DEVICE_INVENTORY_INVALID_FILE');
    const raw: unknown = JSON.parse(await readFile(path, 'utf8'));
    const value = hydrateInventoryAddresses(raw, process.env.HEADEND_DEVICE_CONTROL_SUBNET);
    return { configured: true, document: validateInventoryDocument(value) };
  } catch (error) {
    const code = error instanceof Error ? error.message : 'DEVICE_INVENTORY_UNKNOWN';
    return {
      configured: false,
      reason: 'invalid-configuration',
      message: `Device Inventory configuration is invalid (${code.replace(/[^A-Z0-9_]/g, '_').slice(0, 48)}).`,
    };
  }
}
