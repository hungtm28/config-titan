export type DeviceSite = 'HN' | 'HCM';
export type DeviceBlock = 'gateway' | 'decoder' | 'encoder' | 'transcoder' | 'nea-live';
export type ProductFamily = 'TITAN Edge' | 'TITAN Live' | 'NEA-Live';
export type MonitoringProvider = 'titan-live' | 'pilot-hn' | 'pilot-hcm' | 'nea-live' | null;
export type MonitoringScope = 'continuous' | 'event-driven' | 'physical-only' | 'disabled';
export type DiscoveryState = 'unknown' | 'configured' | 'discovered' | 'unreachable';

export interface DeviceInventoryEntry {
  id: string;
  displayName: string;
  hostname: string | null;
  managementAddress: string | null;
  managementPort: number | null;
  managementUrl?: string | null;
  managementProtocol?: 'http' | 'https';
  managementPath?: string;
  site: DeviceSite;
  block: DeviceBlock;
  productFamily: ProductFamily;
  model: string | null;
  softwareVersion: string | null;
  firmwareVersion: string | null;
  serialNumber: string | null;
  monitoringProvider: MonitoringProvider;
  monitoringScope: MonitoringScope;
  monitoringEnabled: boolean;
  capabilities: string[];
  discoveryState: DiscoveryState;
  lastDiscoveredAt: string | null;
  aliases?: string[];
}

export interface DeviceInventoryDocument {
  schemaVersion: 1;
  source: 'local' | 'synthetic';
  devices: DeviceInventoryEntry[];
}

export type ResolutionStatus =
  | 'resolved'
  | 'unresolved'
  | 'ambiguous'
  | 'out-of-scope'
  | 'physical-only'
  | 'logical-signal'
  | 'logical-group';

export interface DeviceResolution {
  status: ResolutionStatus;
  device?: DeviceInventoryEntry;
  reason: string;
  evidence: string[];
  eventSite: DeviceSite;
  deviceSite?: DeviceSite;
  siteEvidence: 'explicit' | 'inherited' | 'inferred' | 'none';
  candidates: DeviceInventoryEntry[];
}

export type ChannelAssociationState =
  | 'pending-discovery'
  | 'missing-channel-identity'
  | 'resolved'
  | 'ambiguous'
  | 'not-found';

export interface LogicalDeviceGroup {
  id: string;
  eventId: string;
  logicalRole: 'nea-live';
  channelName: string | null;
  channelIdentity: string | null;
  sourceEvidence: string;
  candidatePhysicalDeviceIds: string[];
  verifiedPhysicalDeviceIds: string[];
  associationState: ChannelAssociationState;
  resolutionReason: string;
}

export interface ResolvedAllocation {
  eventId: string;
  allocationId: string;
  resolution: DeviceResolution;
}
