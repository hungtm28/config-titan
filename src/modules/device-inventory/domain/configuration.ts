export function inventoryConfigurationState(configuration: {
  path?: string;
  synthetic?: string;
}) {
  if (configuration.synthetic === '1') return 'synthetic' as const;
  return configuration.path ? 'local' as const : 'not-configured' as const;
}

export function combineControlSubnetSuffix(cidr: string | undefined, suffix: unknown) {
  if (!cidr || !Number.isInteger(suffix) || Number(suffix) < 1 || Number(suffix) > 254) {
    throw new Error('DEVICE_INVENTORY_CONTROL_SUBNET');
  }
  const [network, prefixText] = cidr.split('/');
  const octets = network.split('.').map(Number);
  if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255) || prefixText !== '24') {
    throw new Error('DEVICE_INVENTORY_CONTROL_SUBNET');
  }
  return `${octets[0]}.${octets[1]}.${octets[2]}.${suffix}`;
}

export function hydrateInventoryAddresses(value: unknown, controlSubnet?: string) {
  if (!value || typeof value !== 'object') return value;
  const document = value as { devices?: unknown };
  if (!Array.isArray(document.devices)) return value;
  return {
    ...document,
    devices: document.devices.map((item) => {
      if (!item || typeof item !== 'object') return item;
      const device = item as { managementAddress?: unknown; managementSuffix?: unknown };
      const managementAddressMissing = device.managementAddress === null
        || device.managementAddress === undefined
        || (typeof device.managementAddress === 'string' && device.managementAddress.trim().length === 0);
      if (managementAddressMissing && device.managementSuffix !== undefined) {
        const { managementSuffix, ...rest } = device as typeof device & Record<string, unknown>;
        return { ...rest, managementAddress: combineControlSubnetSuffix(controlSubnet, managementSuffix) };
      }

      const { managementSuffix: _suffix, ...rest } = device as typeof device & Record<string, unknown>;
      return rest;
    }),
  };
}

export function parseAndValidateInventory(raw: string, controlSubnet?: string) {
  const value: unknown = JSON.parse(raw.replace(/^\uFEFF/, ''));
  return validateInventoryDocument(hydrateInventoryAddresses(value, controlSubnet));
}

import { validateInventoryDocument } from './schema';
