import type { MonitoringProjection } from '../ui/monitoring-provider';

export function presentMetric(value: number | null | undefined, suffix = '') {
  return value === null || value === undefined ? '—' : `${value}${suffix}`;
}

export function mergeMonitoringResponse(
  previous: ReadonlyMap<string, MonitoringProjection>,
  next: readonly MonitoringProjection[],
) {
  const merged = new Map(previous);
  for (const state of next) merged.set(state.deviceId, state);
  return merged;
}

export function physicalMonitoringProjection(
  deviceId: string | undefined,
  resolutionStatus: string | undefined,
  projections: ReadonlyMap<string, MonitoringProjection>,
) {
  if (!deviceId || ['physical-only', 'logical-signal', 'logical-group'].includes(resolutionStatus ?? '')) return undefined;
  return projections.get(deviceId);
}
