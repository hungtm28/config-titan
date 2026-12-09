export type IsoDateTime = string;
export type Confidence = 'unknown' | 'inferred' | 'verified';
export type VerificationState = 'unverified' | 'verified';
export type Branch = 'main' | 'backup' | 'unknown';
export type HealthLevel = 'unknown' | 'healthy' | 'warning' | 'critical' | 'offline';
export type AlarmSeverity = 'info' | 'warning' | 'critical';
export type AlarmScope = 'device' | 'event' | 'job' | 'edge';

export interface SourceCoordinate {
  worksheet: string;
  row: number;
  column?: string;
  block?: string;
  columnName?: string;
}

export interface Event {
  id: string;
  identityKey: string;
  deduplicationKey: string;
  broadcastInstance: string;
  legacyIds?: string[];
  title: string;
  checklistDate: string;
  startsAt: IsoDateTime;
  endsAt: IsoDateTime;
  timeZone: 'Asia/Ho_Chi_Minh';
  site: 'HN' | 'HCM' | 'unknown';
  contributionType: 'srt' | 'satellite' | 'direct-feed' | 'studio-talk' | 'unknown';
  format: 'hd' | 'uhd' | 'other' | 'unknown';
  eventType: string;
  sourceFingerprint: string;
  sourceCoordinates: SourceCoordinate[];
  lifecycle: 'upcoming' | 'active' | 'ended' | 'unknown';
  sourceState: 'active' | 'needs-review' | 'needs-verification' | 'archived';
  needsReview: string[];
  allocations: EventAllocation[];
}

export interface EventAllocation {
  id: string;
  eventId: string;
  rawRole: string;
  role: DeviceRole;
  kind: 'device' | 'signal-source';
  branch: Branch;
  sourceCoordinate: SourceCoordinate;
  deviceCandidates: DeviceCandidate[];
  jobCandidates: JobCandidate[];
  warnings: string[];
  rawValue?: string;
  channelNames?: string[];
  outputReferences?: OutputReference[];
}

export interface OutputReference {
  reference: string;
  vlan?: 50 | 62;
}

export interface DeviceCandidate {
  name: string;
  deviceId?: string;
  branch: Branch;
  confidence: Confidence;
  managementIp?: string;
  managementUrl?: string;
  site?: Event['site'];
  siteEvidence?: 'explicit' | 'inherited';
}

export interface JobCandidate {
  id?: string;
  name: string;
  confidence: Confidence;
}

export type DeviceRole =
  | 'signal-source'
  | 'contribution'
  | 'decoder'
  | 'encoder'
  | 'transcoder'
  | 'origin'
  | 'processor'
  | 'distribution'
  | 'unknown';

export interface Device {
  id: string;
  name: string;
  role: DeviceRole;
  site: Event['site'];
  branch: Branch;
  managementIp?: string;
}

export interface Job {
  id: string;
  name: string;
  eventId: string;
  deviceId?: string;
  status: 'planned' | 'active' | 'missing' | 'unknown';
}

export interface TopologyRoleRule {
  role: DeviceRole;
  required: boolean;
  minimum: number;
  maximum?: number;
  branches?: Branch[];
}

export interface TopologyEdgeRule {
  id: string;
  fromRole: DeviceRole;
  toRole: DeviceRole;
  optional?: boolean;
}

export interface TopologyTemplate {
  id: string;
  name: string;
  version: number;
  description: string;
  matchKinds: string[];
  roles: TopologyRoleRule[];
  edges: TopologyEdgeRule[];
}

export interface TopologyNode {
  id: string;
  eventId: string;
  semanticKey: string;
  role: DeviceRole;
  kind: 'device' | 'signal-source';
  label: string;
  signalReference?: string;
  protocol?: 'udp' | 'srt' | 'rtp' | 'http' | 'other';
  port?: number;
  vlan?: number;
  deviceId?: string;
  jobId?: string;
  jobIds?: string[];
  channelNames?: string[];
  outputReferences?: OutputReference[];
  managementIp?: string;
  managementUrl?: string;
  site?: Event['site'];
  branch: Branch;
  origin: 'generated' | 'manual';
  evidence: SourceCoordinate | string;
  connectionConfidence: Confidence;
  verificationState: VerificationState;
  stateSource: string;
  state: HealthLevel;
  placeholder: boolean;
  resolutionStatus?: 'resolved' | 'unresolved' | 'ambiguous' | 'out-of-scope' | 'physical-only' | 'logical-signal' | 'logical-group';
  resolutionReason?: string;
  resolutionEvidence?: string[];
  eventSite?: Event['site'];
  deviceSiteEvidence?: 'explicit' | 'inherited' | 'inferred' | 'none';
  position?: { x: number; y: number };
}

export interface TopologyOverrideDelta {
  eventIdentityKey: string;
  baseRevision: string;
  nodePositions: Record<string, { x: number; y: number }>;
  hiddenNodeIds: string[];
  manualNodes: TopologyNode[];
  manualEdges: TopologyEdge[];
  removedEdgeIds: string[];
  updatedAt: IsoDateTime;
}

export interface TopologyEdge {
  id: string;
  eventId: string;
  semanticKey: string;
  from: string;
  to: string;
  origin: 'generated' | 'manual';
  evidence: SourceCoordinate | string;
  connectionConfidence: Confidence;
  verificationState: VerificationState;
  stateSource: string;
  state: HealthLevel;
  placeholder: boolean;
}

export interface GeneratedTopology {
  eventId: string;
  eventIdentityKey?: string;
  templateId: string | null;
  generatedAt: IsoDateTime;
  revision: string;
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  warnings: string[];
}

export interface ManualOverride {
  id: string;
  baseRevision: string;
  eventId: string;
  target: 'node' | 'edge';
  targetId: string;
  patch: Record<string, unknown>;
  createdAt: IsoDateTime;
  conflict: boolean;
}

export interface DeviceState {
  deviceId: string;
  state: Exclude<HealthLevel, 'healthy'> | 'online';
  observedAt: IsoDateTime;
  providerId: string;
  reason?: string;
}

export interface SignalState {
  edgeId: string;
  state: HealthLevel;
  observedAt: IsoDateTime;
  providerId: string;
  reason?: string;
}

export interface Alarm {
  id: string;
  scope: AlarmScope;
  severity: AlarmSeverity;
  title: string;
  message?: string;
  eventId?: string;
  deviceId?: string;
  jobId?: string;
  edgeId?: string;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  acknowledgedAt?: IsoDateTime;
  recoveredAt?: IsoDateTime;
  sourceProvider: string;
}

export interface EventHealth {
  eventId: string;
  health: HealthLevel;
  alarmIds: string[];
  evaluatedAt: IsoDateTime;
}
