import type { DataQuality, DeviceObservation, Health, ResourceMetrics, WorkloadState } from '../domain/models';

export function normalizeObservation(observation: DeviceObservation): DeviceObservation {
  const metrics = observation.metrics ? normalizeMetrics(observation.metrics, observation.providerId) : undefined;
  return {
    ...observation,
    reachability: observation.reachability ?? 'unknown',
    health: observation.health ?? 'unknown',
    workload: observation.workload ?? 'unknown',
    capabilityState: observation.capabilityState ?? 'unknown',
    metrics,
  };
}

function observationQuality(value: DataQuality | undefined): DataQuality {
  return value ?? 'unknown';
}

function normalizeMetrics(metrics: Partial<ResourceMetrics>, fallback: string): Partial<ResourceMetrics> {
  return {
    ...metrics,
    cpu: metrics.cpu ? {
      ...metrics.cpu,
      source: metrics.cpu.source ?? fallback,
      dataQuality: observationQuality(metrics.cpu.dataQuality),
    } : null,
    memory: metrics.memory ? {
      ...metrics.memory,
      source: metrics.memory.source ?? fallback,
      dataQuality: observationQuality(metrics.memory.dataQuality),
    } : null,
    temperature: metrics.temperature ?? [],
    workload: metrics.workload ?? {
      runningJobCount: null,
      totalJobCount: null,
      codec: null,
      inputResolution: null,
      outputResolution: null,
      outputCount: null,
    },
  };
}

export function inferDeviceHealth(observation: DeviceObservation): Health {
  if (observation.capabilityState === 'unsupported') return 'unknown';
  return observation.health ?? 'unknown';
}

export function inferWorkload(observation: DeviceObservation): WorkloadState {
  if (observation.workload) return observation.workload;
  const running = observation.metrics?.workload?.runningJobCount;
  return typeof running === 'number' ? running > 0 ? 'active' : 'unknown' : 'unknown';
}
