import type { Alarm, DeviceState, EventHealth, GeneratedTopology, SignalState } from '../domain/models';

function alarmId(parts: string[]): string {
  return parts.join(':');
}

export function evaluateAlarms(
  topologies: GeneratedTopology[],
  deviceStates: readonly DeviceState[],
  signalStates: readonly SignalState[],
  evaluatedAt: string,
): { alarms: Alarm[]; health: EventHealth[] } {
  const alarms: Alarm[] = [];
  for (const state of deviceStates) {
    if (state.state === 'online') continue;
    alarms.push({
      id: alarmId(['device', state.deviceId, state.state]),
      scope: 'device',
      severity: state.state === 'offline' ? 'critical' : 'warning',
      title: `Device ${state.state}`,
      message: state.reason,
      deviceId: state.deviceId,
      createdAt: state.observedAt,
      updatedAt: evaluatedAt,
      sourceProvider: state.providerId,
    });
  }
  for (const state of signalStates) {
    if (state.state === 'healthy') continue;
    alarms.push({
      id: alarmId(['edge', state.edgeId, state.state]),
      scope: 'edge',
      severity: state.state === 'critical' || state.state === 'offline' ? 'critical' : 'warning',
      title: `Signal ${state.state}`,
      message: state.reason,
      edgeId: state.edgeId,
      createdAt: state.observedAt,
      updatedAt: evaluatedAt,
      sourceProvider: state.providerId,
    });
  }

  const health = topologies.map((topology): EventHealth => {
    const eventDeviceIds = new Set(topology.nodes.flatMap((node) => node.deviceId ? [node.deviceId] : []));
    const eventEdgeIds = new Set(topology.edges.map((edge) => edge.id));
    const scoped = alarms.filter((alarm) =>
      alarm.eventId === topology.eventId
      || Boolean(alarm.deviceId && eventDeviceIds.has(alarm.deviceId))
      || Boolean(alarm.edgeId && eventEdgeIds.has(alarm.edgeId)),
    );
    const state = scoped.some((alarm) => alarm.severity === 'critical')
      ? 'critical'
      : scoped.some((alarm) => alarm.severity === 'warning')
        ? 'warning'
        : topology.nodes.length > 0 ? 'healthy' : 'unknown';
    return {
      eventId: topology.eventId,
      health: state,
      alarmIds: [...new Set(scoped.map((alarm) => alarm.id))],
      evaluatedAt,
    };
  });

  return {
    alarms: [...new Map(alarms.map((alarm) => [alarm.id, alarm])).values()],
    health,
  };
}
