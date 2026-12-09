import type { CachedObservation, DataFreshness, DeviceMonitoringState, DeviceObservation, MonitoringCapabilityGroup, ObservationErrorKind } from '../domain/models';

export class MonitoringStateCache {
  private states = new Map<string, DeviceMonitoringState>();

  state(deviceId: string): DeviceMonitoringState {
    return this.states.get(deviceId) ?? {
      deviceId,
      monitoringStatus: 'not-monitored',
      reachability: 'unknown',
      health: 'unknown',
      workload: 'unknown',
      freshness: 'no-data',
      latestByCapability: {},
      providerStatus: {},
      updatedAt: null,
    };
  }

  setStatus(deviceId: string, monitoringStatus: DeviceMonitoringState['monitoringStatus']) {
    const state = this.state(deviceId);
    this.states.set(deviceId, { ...state, monitoringStatus });
  }

  recordAttempt(deviceId: string, capability: MonitoringCapabilityGroup, at: string) {
    const state = this.state(deviceId);
    const previous = state.latestByCapability[capability];
    this.states.set(deviceId, {
      ...state,
      latestByCapability: {
        ...state.latestByCapability,
        [capability]: previous ? { ...previous, lastAttemptAt: at } : {
          observation: placeholder(deviceId, capability, at),
          lastAttemptAt: at,
          lastSuccessAt: null,
          errorKind: 'none',
          error: null,
          consecutiveFailures: 0,
          freshness: 'no-data',
        },
      },
    });
  }

  recordSuccess(observation: DeviceObservation) {
    const state = this.state(observation.deviceId);
    const previous = state.latestByCapability[observation.capability];
    if (previous && Date.parse(previous.observation.observedAt) > Date.parse(observation.observedAt)) return false;
    this.states.set(observation.deviceId, {
      ...state,
      monitoringStatus: state.monitoringStatus === 'not-monitored' ? 'enabled' : state.monitoringStatus,
      reachability: observation.reachability && observation.reachability !== 'unknown'
        ? observation.reachability
        : state.reachability,
      health: observation.health && observation.health !== 'unknown'
        ? observation.health
        : state.health,
      workload: observation.workload && observation.workload !== 'unknown'
        ? observation.workload
        : state.workload,
      freshness: 'fresh',
      latestByCapability: {
        ...state.latestByCapability,
        [observation.capability]: {
          observation,
          lastAttemptAt: observation.receivedAt,
          lastSuccessAt: observation.receivedAt,
          errorKind: 'none',
          error: null,
          consecutiveFailures: 0,
          freshness: 'fresh',
        },
      },
      updatedAt: observation.receivedAt,
    });
    return true;
  }

  recordFailure(deviceId: string, capability: MonitoringCapabilityGroup, at: string, errorKind: ObservationErrorKind, error: string) {
    const state = this.state(deviceId);
    const previous = state.latestByCapability[capability];
    const current = previous ?? {
      observation: placeholder(deviceId, capability, at),
      lastAttemptAt: at,
      lastSuccessAt: null,
      errorKind: 'none' as ObservationErrorKind,
      error: null,
      consecutiveFailures: 0,
      freshness: 'no-data' as DataFreshness,
    };
    this.states.set(deviceId, {
      ...state,
      freshness: current.lastSuccessAt ? state.freshness : 'no-data',
      latestByCapability: {
        ...state.latestByCapability,
        [capability]: {
          ...current,
          lastAttemptAt: at,
          errorKind,
          error,
          consecutiveFailures: current.consecutiveFailures + 1,
        },
      },
      updatedAt: at,
    });
  }

  markFreshness(now: number, ttlMs: (capability: MonitoringCapabilityGroup) => number) {
    for (const [deviceId, state] of this.states) {
      const latestByCapability = Object.fromEntries(Object.entries(state.latestByCapability).map(([key, cached]) => {
        if (!cached.lastSuccessAt) return [key, { ...cached, freshness: 'no-data' as const }];
        const age = now - Date.parse(cached.lastSuccessAt);
        return [key, { ...cached, freshness: age <= ttlMs(key as MonitoringCapabilityGroup) ? 'fresh' as const : 'stale' as const }];
      })) as DeviceMonitoringState['latestByCapability'];
      const values = Object.values(latestByCapability);
      this.states.set(deviceId, {
        ...state,
        latestByCapability,
        freshness: values.length === 0 ? 'no-data' : values.every((item) => item.freshness === 'stale') ? 'stale' : values.some((item) => item.freshness === 'fresh') ? 'fresh' : 'no-data',
      });
    }
  }

  projection() {
    return [...this.states.values()].map((state) => ({
      deviceId: state.deviceId,
      monitoringStatus: state.monitoringStatus,
      reachability: state.reachability,
      health: state.health,
      workload: state.workload,
      freshness: state.freshness,
      updatedAt: state.updatedAt,
      capabilities: Object.fromEntries(Object.entries(state.latestByCapability).map(([key, cached]) => [key, {
        freshness: cached.freshness,
        lastAttemptAt: cached.lastAttemptAt,
        lastSuccessAt: cached.lastSuccessAt,
        errorKind: cached.errorKind,
        consecutiveFailures: cached.consecutiveFailures,
        error: cached.error,
        observedAt: cached.lastSuccessAt ? cached.observation.observedAt : null,
        observation: cached.lastSuccessAt ? cached.observation : undefined,
      }])),
      providerStatus: state.providerStatus,
    }));
  }
}

function placeholder(deviceId: string, capability: MonitoringCapabilityGroup, at: string): DeviceObservation {
  return {
    deviceId,
    providerId: 'not-known',
    capability,
    observedAt: at,
    receivedAt: at,
    reachability: 'unknown',
    health: 'unknown',
    workload: 'unknown',
    capabilityState: 'unknown',
  };
}
