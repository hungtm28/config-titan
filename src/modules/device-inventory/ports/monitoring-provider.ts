export type DeviceMonitoringProviderId =
  | 'titan-live-direct'
  | 'pilot-hn'
  | 'pilot-hcm'
  | 'nea-live-broker'
  | 'nea-dvr'
  | 'titan-edge-direct'
  | 'grafana-temperature';

export interface MonitoringCapability {
  id: DeviceMonitoringProviderId;
  state: 'prepared' | 'deferred';
  scope: 'device' | 'job' | 'channel' | 'temperature';
}

export interface DeviceMonitoringProvider {
  readonly id: DeviceMonitoringProviderId;
  listCapabilities(): MonitoringCapability[];
  isImplemented(): false;
}

export const monitoringProviderPreparation: MonitoringCapability[] = [
  { id: 'titan-live-direct', state: 'prepared', scope: 'device' },
  { id: 'pilot-hn', state: 'prepared', scope: 'job' },
  { id: 'pilot-hcm', state: 'prepared', scope: 'job' },
  { id: 'nea-live-broker', state: 'prepared', scope: 'channel' },
  { id: 'nea-dvr', state: 'prepared', scope: 'channel' },
  { id: 'titan-edge-direct', state: 'deferred', scope: 'device' },
  { id: 'grafana-temperature', state: 'deferred', scope: 'temperature' },
];
