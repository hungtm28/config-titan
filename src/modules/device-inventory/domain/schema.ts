import { z } from 'zod';
import type { DeviceInventoryDocument, DeviceInventoryEntry } from './models';

const deviceSchema = z.object({
  id: z.string().min(1),
  displayName: z.string().min(1),
  hostname: z.string().min(1).nullable(),
  managementAddress: z.string().ip({ version: 'v4' }).nullable(),
  managementPort: z.number().int().min(1).max(65535).nullable(),
  managementUrl: z.string().url().nullable().optional(),
  managementProtocol: z.enum(['http', 'https']).optional(),
  managementPath: z.string().startsWith('/').optional(),
  site: z.enum(['HN', 'HCM']),
  block: z.enum(['gateway', 'decoder', 'encoder', 'transcoder', 'nea-live']),
  productFamily: z.enum(['TITAN Edge', 'TITAN Live', 'NEA-Live']),
  model: z.string().min(1).nullable(),
  softwareVersion: z.string().min(1).nullable(),
  firmwareVersion: z.string().min(1).nullable(),
  serialNumber: z.string().min(1).nullable(),
  monitoringProvider: z.enum(['titan-live', 'pilot-hn', 'pilot-hcm', 'nea-live']).nullable(),
  monitoringScope: z.enum(['continuous', 'event-driven', 'physical-only', 'disabled']),
  monitoringEnabled: z.boolean(),
  capabilities: z.array(z.string().min(1)).default([]),
  discoveryState: z.enum(['unknown', 'configured', 'discovered', 'unreachable']),
  lastDiscoveredAt: z.string().datetime({ offset: true }).nullable(),
  aliases: z.array(z.string().min(1)).optional(),
});

export const inventorySchema = z.object({
  schemaVersion: z.literal(1),
  source: z.enum(['local', 'synthetic']),
  devices: z.array(deviceSchema),
});

export function validateInventoryDocument(value: unknown): DeviceInventoryDocument {
  const parsed = inventorySchema.parse(value);
  const deviceIds = new Set<string>();
  const addresses = new Set<string>();
  for (const device of parsed.devices) {
    if (deviceIds.has(device.id)) throw new Error('DEVICE_INVENTORY_DUPLICATE_ID');
    deviceIds.add(device.id);
    if (device.managementAddress) {
      if (addresses.has(device.managementAddress)) throw new Error('DEVICE_INVENTORY_DUPLICATE_ADDRESS');
      addresses.add(device.managementAddress);
    }
  }
  return parsed as DeviceInventoryDocument;
}

export function validateInventoryEntry(value: unknown): DeviceInventoryEntry {
  return deviceSchema.parse(value) as DeviceInventoryEntry;
}
