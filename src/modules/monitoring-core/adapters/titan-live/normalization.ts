import type { DeviceObservation, JobObservation } from '../../domain/models';
import type { z } from 'zod';
import {
  titanAlarmsSchema,
  titanAlarmCountSchema,
  titanCpuSchema,
  titanMemorySchema,
  titanServiceMonitoringSchema,
  titanServicesSchema,
  titanServiceStatesSchema,
  titanSystemStatusSchema,
  titanVersionSchema,
} from './validators';

type Value<T extends z.ZodType> = z.infer<T>;
type Inputs = {
  deviceId: string;
  observedAt: string;
  version?: Value<typeof titanVersionSchema>;
  cpu?: Value<typeof titanCpuSchema>;
  memory?: Value<typeof titanMemorySchema>;
  system?: Value<typeof titanSystemStatusSchema>;
  services?: Value<typeof titanServicesSchema>;
  states?: Value<typeof titanServiceStatesSchema>;
  monitoring?: Value<typeof titanServiceMonitoringSchema>;
  alarms?: Value<typeof titanAlarmsSchema>;
  alarmCount?: Value<typeof titanAlarmCountSchema>;
};

export function normalizeTitanObservation(capability: DeviceObservation['capability'], input: Inputs): DeviceObservation {
  const base = {
    deviceId: input.deviceId,
    providerId: 'titan-live',
    capability,
    observedAt: input.observedAt,
    receivedAt: input.observedAt,
    reachability: input.system ? systemReachability(input.system) : undefined,
    health: 'unknown' as const,
    workload: 'unknown' as const,
    capabilityState: 'supported' as const,
  };
  if (capability === 'identity') {
    return {
      ...base,
      identity: {
        softwareVersion: input.version?.version ?? null,
        productName: input.version?.name ?? null,
      },
    };
  }
  if (capability === 'resources') {
    const totalBytes = moToBytes(input.memory?.MemorySize);
    const usedBytes = moToBytes(input.memory?.MemoryUsage);
    return {
      ...base,
      metrics: {
        cpu: input.cpu?.CPULoad === undefined ? null : {
          utilizationPercent: input.cpu.CPULoad,
          observedAt: input.observedAt,
          source: 'titan-live',
          dataQuality: 'provider-reported',
        },
        memory: totalBytes === null || usedBytes === null ? null : {
          totalBytes,
          usedBytes,
          utilizationPercent: totalBytes > 0 ? usedBytes / totalBytes * 100 : 0,
          observedAt: input.observedAt,
          source: 'titan-live',
          dataQuality: 'provider-reported',
        },
        workload: emptyWorkload(),
      },
    };
  }
  if (capability === 'jobs') {
    const jobs = normalizedJobs(input);
    return { ...base, jobs, workload: jobs.some((job) => job.state === 'active') ? 'active' : jobs.length ? 'idle' : 'unknown', metrics: { workload: {
      ...emptyWorkload(),
      runningJobCount: jobs.length ? jobs.filter((job) => job.state === 'active').length : null,
      totalJobCount: input.services?.length ?? (jobs.length || null),
    } } };
  }
  if (capability === 'alarms') {
    return {
      ...base,
      health: 'unknown',
      alarms: input.alarms?.map((alarm) => ({
        id: alarm.UID ?? `${alarm.Type}:${alarm.Dates.Start}:${alarm.Name}`,
        severity: 'warning' as const,
        message: alarm.Description || alarm.Name,
        observedAt: alarm.Dates.End || alarm.Dates.Start,
        source: 'titan-live',
      })) ?? [],
    };
  }
  if (capability === 'input-output') {
    const activeOutputs = input.states?.reduce((sum, item) => {
      const indexes = item.ServiceState.ActiveOutputIndexes;
      const count = indexes?.reduce<number>((total, entry) => total + (Array.isArray(entry) ? entry.length : 1), 0) ?? 0;
      return sum + count;
    }, 0);
    return { ...base, metrics: { workload: {
      ...emptyWorkload(),
      outputCount: activeOutputs ?? null,
    } } };
  }
  return base;
}

function normalizedJobs(input: Inputs): JobObservation[] {
  const configured = new Map((input.services ?? []).map((service) => [service.UID, service.Name ?? null]));
  const states = new Map((input.states ?? []).map((service) => [service.UID, service.ServiceState.State]));
  const monitoring = new Map((input.monitoring ?? []).map((service) => [service.UID, service.Monitoring]));
  const ids = new Set([...configured.keys(), ...states.keys(), ...monitoring.keys()]);
  return [...ids].map((id) => ({
    id,
    name: configured.get(id) ?? (monitoring.has(id) ? id : null),
    state: states.get(id) === 'Encoding' && monitoring.get(id) === 'Online' ? 'active'
      : monitoring.get(id) && ['Critical', 'Warning', 'Error', 'Down'].includes(monitoring.get(id)!) ? 'error'
        : states.get(id) === 'Stopped' ? 'idle' : 'unknown',
    codec: null,
    observedAt: input.observedAt,
    source: 'titan-live',
  }));
}

function systemReachability(system: Value<typeof titanSystemStatusSchema>) {
  return Object.values(system).length > 0 ? 'reachable' as const : 'unknown' as const;
}

function moToBytes(value: number | undefined) {
  return value === undefined ? null : value * 1024 * 1024;
}

function emptyWorkload() {
  return {
    runningJobCount: null,
    totalJobCount: null,
    codec: null,
    inputResolution: null,
    outputResolution: null,
    outputCount: null,
  };
}
