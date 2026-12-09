import type { DeviceBlock, DeviceInventoryDocument, DeviceInventoryEntry, DeviceSite, MonitoringProvider, MonitoringScope, ProductFamily } from '../domain/models';

function device(
  site: DeviceSite,
  block: DeviceBlock,
  suffix: number,
  options: { pair?: 'main' | 'slave'; monitoringProvider?: MonitoringProvider; monitoringScope?: MonitoringScope } = {},
): DeviceInventoryEntry {
  const productFamily: ProductFamily = block === 'transcoder' ? 'TITAN Live' : block === 'nea-live' ? 'NEA-Live' : 'TITAN Edge';
  const prefix = block === 'nea-live' ? 'NEA-Live' : block === 'transcoder' ? 'TITAN Live' : 'TITAN Edge';
  const suffixLabel = options.pair ? ` ${options.pair === 'main' ? 'Main' : 'Slave'}` : ` ${suffix}`;
  const monitoringProvider = options.monitoringProvider
    ?? (block === 'nea-live' ? 'nea-live' : site === 'HN' ? 'pilot-hn' : block === 'gateway' ? 'pilot-hcm' : 'pilot-hcm');
  const monitoringScope = options.monitoringScope
    ?? (site === 'HCM' && block === 'transcoder' ? 'event-driven' : 'continuous');
  return {
    id: `${site.toLowerCase()}-${block}-${suffix}`,
    displayName: `${site} ${prefix}${suffixLabel}`,
    hostname: null,
    managementAddress: `192.0.2.${suffix}`,
    managementPort: block === 'nea-live' ? 8443 : null,
    site,
    block,
    productFamily,
    model: null,
    softwareVersion: null,
    firmwareVersion: null,
    serialNumber: null,
    monitoringProvider,
    monitoringScope,
    monitoringEnabled: true,
    capabilities: block === 'nea-live' ? ['channels'] : ['jobs'],
    discoveryState: 'configured',
    lastDiscoveredAt: null,
    aliases: block === 'nea-live' ? [`NEA-Live ${options.pair === 'main' ? 'Main' : 'Slave'}`] : undefined,
  };
}

export function syntheticInventory(): DeviceInventoryDocument {
  const hn: DeviceInventoryEntry[] = [
    device('HN', 'gateway', 65),
    ...[202, 203].map((suffix) => device('HN', 'decoder', suffix)),
    ...[216, 217, 218].map((suffix) => device('HN', 'encoder', suffix)),
    ...[163, ...range(183, 199), 233, 234].map((suffix) => device('HN', 'transcoder', suffix)),
    device('HN', 'nea-live', 225, { pair: 'main' }),
    device('HN', 'nea-live', 226, { pair: 'slave' }),
  ];
  const hcm: DeviceInventoryEntry[] = [
    device('HCM', 'gateway', 64),
    ...[200, 201].map((suffix) => device('HCM', 'decoder', suffix)),
    ...[213, 214, 215].map((suffix) => device('HCM', 'encoder', suffix)),
    ...[...range(164, 182), 235].map((suffix) => device('HCM', 'transcoder', suffix, { monitoringProvider: 'pilot-hcm', monitoringScope: 'event-driven' })),
    device('HCM', 'nea-live', 223, { pair: 'main', monitoringProvider: 'pilot-hcm', monitoringScope: 'continuous' }),
    device('HCM', 'nea-live', 224, { pair: 'slave', monitoringProvider: 'pilot-hcm', monitoringScope: 'continuous' }),
  ];
  return { schemaVersion: 1, source: 'synthetic', devices: [...hn, ...hcm] };
}

function range(start: number, end: number) {
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}
