import { z } from 'zod';
import type { DeviceInventoryEntry } from '../../../device-inventory/domain/models';
import type { TitanLiveDeviceConfiguration } from './configuration';

const credentialReferenceSchema = z.object({
  username: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  password: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
});

const defaultsSchema = z.object({
  timeoutMs: z.number().int().min(1_000).optional(),
  tlsVerify: z.boolean().optional(),
  role: z.literal('Monitoring').optional(),
}).strict();

const deviceSchema = z.object({
  deviceId: z.string().min(1),
  approved: z.boolean(),
  enabled: z.boolean(),
  credentialRef: credentialReferenceSchema,
  timeoutMs: z.number().int().min(1_000).optional(),
  tlsVerify: z.boolean().optional(),
  allowInsecureHttp: z.boolean().optional(),
  role: z.literal('Monitoring').optional(),
}).strict();

const documentSchema = z.object({
  schemaVersion: z.literal(1),
  defaults: defaultsSchema.default({}),
  devices: z.array(deviceSchema).min(1),
}).strict();

export type TitanLiveRegistration = {
  devices: TitanLiveDeviceConfiguration[];
  validDeviceIds: string[];
  rejected: Array<{ deviceId: string; reason: string }>;
  totals: { configured: number; approved: number; enabled: number; valid: number };
};

export function parseTitanLiveMonitoringConfiguration(
  raw: string,
  inventory: readonly DeviceInventoryEntry[],
  environment: NodeJS.ProcessEnv = process.env,
): TitanLiveRegistration {
  const parsed = documentSchema.safeParse(JSON.parse(raw.replace(/^\uFEFF/, '')));
  if (!parsed.success) throw new Error('TITAN_LIVE_CONFIG_INVALID');
  const byId = new Map(inventory.map((device) => [device.id, device]));
  const seen = new Set<string>();
  const devices: TitanLiveDeviceConfiguration[] = [];
  const rejected: TitanLiveRegistration['rejected'] = [];
  let approved = 0;
  let enabled = 0;
  for (const item of parsed.data.devices) {
    if (seen.has(item.deviceId)) {
      rejected.push({ deviceId: item.deviceId, reason: 'duplicate-device-id' });
      continue;
    }
    seen.add(item.deviceId);
    if (item.approved) approved += 1;
    if (item.enabled) enabled += 1;
    if (!item.approved || !item.enabled) {
      rejected.push({ deviceId: item.deviceId, reason: !item.approved ? 'not-approved' : 'disabled' });
      continue;
    }
    const inventoryDevice = byId.get(item.deviceId);
    if (!inventoryDevice) {
      rejected.push({ deviceId: item.deviceId, reason: 'inventory-device-missing' });
      continue;
    }
    if (inventoryDevice.productFamily !== 'TITAN Live') {
      rejected.push({ deviceId: item.deviceId, reason: 'inventory-product-family-invalid' });
      continue;
    }
    if (!isTitanLiveProvider(inventoryDevice.monitoringProvider, inventoryDevice.site)) {
      rejected.push({ deviceId: item.deviceId, reason: `inventory-provider-unsupported:${inventoryDevice.monitoringProvider ?? 'null'}` });
      continue;
    }
    if (!inventoryDevice.managementAddress) {
      rejected.push({ deviceId: item.deviceId, reason: 'inventory-management-address-missing' });
      continue;
    }
    const username = environment[item.credentialRef.username];
    const password = environment[item.credentialRef.password];
    if (!username || !password) {
      rejected.push({ deviceId: item.deviceId, reason: 'credential-reference-missing' });
      continue;
    }

    function isTitanLiveProvider(
      provider: DeviceInventoryEntry['monitoringProvider'],
      site: DeviceInventoryEntry['site'],
    ) {
      return provider === 'titan-live'
        || (site === 'HN' && provider === 'pilot-hn')
        || (site === 'HCM' && provider === 'pilot-hcm');
    }
    const tlsVerify = item.tlsVerify ?? parsed.data.defaults.tlsVerify ?? true;
    const allowInsecureHttp = item.allowInsecureHttp === true;
    if (!tlsVerify) {
      rejected.push({ deviceId: item.deviceId, reason: 'tls-policy-invalid' });
      continue;
    }
    const protocol = inventoryDevice.managementProtocol
      ?? (inventoryDevice.managementPort === 443 ? 'https' : 'http');
    const origin = new URL(`${protocol}://${inventoryDevice.managementAddress}${inventoryDevice.managementPort ? `:${inventoryDevice.managementPort}` : ''}`);
    if (!['http:', 'https:'].includes(origin.protocol) || origin.hostname !== inventoryDevice.managementAddress) {
      rejected.push({ deviceId: item.deviceId, reason: 'management-address-mismatch' });
      continue;
    }
    if (origin.protocol === 'http:' && !allowInsecureHttp) {
      rejected.push({ deviceId: item.deviceId, reason: 'insecure-http-not-approved' });
      continue;
    }
    devices.push({
      deviceId: item.deviceId,
      baseUrl: origin.href.replace(/\/+$/, ''),
      username,
      password,
      timeoutMs: item.timeoutMs ?? parsed.data.defaults.timeoutMs ?? 10_000,
    });
  }
  return {
    devices,
    validDeviceIds: devices.map((device) => device.deviceId),
    rejected,
    totals: {
      configured: parsed.data.devices.length,
      approved,
      enabled,
      valid: devices.length,
    },
  };
}
