export type MonitoringCapabilityGroup =
  | 'identity' | 'reachability' | 'resources' | 'jobs' | 'channels'
  | 'alarms' | 'input-output' | 'temperature' | 'redundancy';
export type Reachability = 'reachable' | 'unreachable' | 'unknown';
export type Health = 'healthy' | 'warning' | 'critical' | 'unknown';
export type WorkloadState = 'active' | 'idle' | 'unknown';
export type DataFreshness = 'fresh' | 'stale' | 'no-data';
export type CapabilityState = 'supported' | 'unsupported' | 'unknown';
export type MonitoringStatus = 'enabled' | 'disabled' | 'not-monitored';
export type DataQuality = 'verified' | 'provider-reported' | 'estimated' | 'unknown';
export type ObservationErrorKind = 'none' | 'timeout' | 'network' | 'auth' | 'schema' | 'cancelled' | 'unknown';
export type ProviderScope = 'device' | 'provider';
export type CollectionMode = 'active' | 'idle' | 'unknown';

export interface ObservationValue<T> {
  value: T;
  observedAt: string;
  receivedAt: string;
  source: string;
  dataQuality: DataQuality;
}

export interface ResourceMetrics {
  cpu: { utilizationPercent: number; observedAt: string; source: string; dataQuality: DataQuality } | null;
  memory: { usedBytes: number; totalBytes: number; utilizationPercent: number; observedAt: string; source: string; dataQuality: DataQuality } | null;
  temperature: Array<{ sensorId: string; sensorName: string | null; celsius: number; observedAt: string; source: string; dataQuality: DataQuality }>;
  workload: {
    runningJobCount: number | null;
    totalJobCount: number | null;
    codec: string | null;
    inputResolution: string | null;
    outputResolution: string | null;
    outputCount: number | null;
  };
}

export interface MetricObservation {
  deviceId: string;
  capability: MonitoringCapabilityGroup;
  observedAt: string;
  receivedAt: string;
  source: string;
  metrics?: Partial<ResourceMetrics>;
}

export interface DeviceObservation {
  deviceId: string;
  providerId: string;
  capability: MonitoringCapabilityGroup;
  observedAt: string;
  receivedAt: string;
  reachability?: Reachability;
  health?: Health;
  workload?: WorkloadState;
  capabilityState?: CapabilityState;
  metrics?: Partial<ResourceMetrics>;
  jobs?: JobObservation[];
  channels?: ChannelObservation[];
  alarms?: AlarmObservation[];
  identity?: {
    softwareVersion: string | null;
    productName: string | null;
  };
}

export interface JobObservation {
  id: string;
  name: string | null;
  state: 'active' | 'idle' | 'error' | 'unknown';
  codec: string | null;
  observedAt: string;
  source: string;
}

export interface ChannelObservation {
  id: string;
  name: string | null;
  state: 'active' | 'idle' | 'error' | 'unknown';
  observedAt: string;
  source: string;
}

export interface AlarmObservation {
  id: string;
  severity: 'warning' | 'critical';
  message: string | null;
  observedAt: string;
  source: string;
}

export interface ProviderStatus {
  providerId: string;
  status: 'ready' | 'degraded' | 'unreachable' | 'auth-error' | 'disabled' | 'unknown';
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  errorKind: ObservationErrorKind;
  consecutiveFailures: number;
  nextAttemptAt: string | null;
}

export interface DeviceMonitoringState {
  deviceId: string;
  monitoringStatus: MonitoringStatus;
  reachability: Reachability;
  health: Health;
  workload: WorkloadState;
  freshness: DataFreshness;
  latestByCapability: Partial<Record<MonitoringCapabilityGroup, CachedObservation>>;
  providerStatus: Record<string, ProviderStatus>;
  updatedAt: string | null;
}

export interface CachedObservation {
  observation: DeviceObservation;
  lastAttemptAt: string;
  lastSuccessAt: string | null;
  errorKind: ObservationErrorKind;
  error: string | null;
  consecutiveFailures: number;
  freshness: DataFreshness;
}

export interface PollingTask {
  id: string;
  deviceId: string;
  providerId: string;
  capability: MonitoringCapabilityGroup;
  intervalMs: number;
  priority: number;
  nextRunAt: number;
  timeoutMs: number;
  maxRetries: number;
}

export interface TaskDiagnostic {
  id: string;
  deviceId: string;
  providerId: string;
  capability: MonitoringCapabilityGroup;
  active: boolean;
  collectionMode: CollectionMode;
  nextRunAt: string;
  backoffActive: boolean;
  requestCount: number;
  skippedCount: number;
  lastLatencyMs: number | null;
  collectionDurationMs: number | null;
  scheduleDelayMs: number;
  coalescedCycleCount: number;
  effectiveIntervalMs: number | null;
  queueWaitMs: number;
  deviceLockWaitMs: number;
  deadlineMissCount: number;
}

export interface MonitoringPolicy {
  deviceId: string;
  providerId: string;
  site: 'HN' | 'HCM';
  mode: 'continuous' | 'event-driven' | 'disabled' | 'not-monitored';
  activeEventIds: string[];
  capabilities: MonitoringCapabilityGroup[];
  intervalsMs: Partial<Record<MonitoringCapabilityGroup, number>>;
}

export interface MonitoringPolicyInput {
  deviceId: string;
  site: 'HN' | 'HCM';
  block: 'gateway' | 'decoder' | 'encoder' | 'transcoder' | 'nea-live';
  monitoringEnabled: boolean;
  monitoringScope: 'continuous' | 'event-driven' | 'physical-only' | 'disabled';
  providerId: string | null;
  activeEventIds?: string[];
}
