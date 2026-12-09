import type { DeviceInventoryEntry } from '../../device-inventory/domain/models';
import type { MonitoringProjection } from '../../monitoring-core/ui/monitoring-provider';
import type { Event, GeneratedTopology } from '../domain/models';

export type DailyAlarm = {
  id: string;
  deviceId: string;
  deviceName: string;
  site: DeviceInventoryEntry['site'];
  severity: 'warning' | 'critical';
  message: string | null;
  jobName: string | null;
  observedAt: string | null;
  freshness: 'fresh' | 'stale';
  relatedEvents: Array<{ id: string; title: string }>;
};

export function aggregateDailyAlarms(input: {
  monitoring: ReadonlyMap<string, MonitoringProjection>;
  inventory: readonly DeviceInventoryEntry[];
  events: readonly Event[];
  topologies: readonly GeneratedTopology[];
  monitoringDate: string;
  lifecycle: Record<string, { status: string }>;
}): DailyAlarm[] {
  const eligibleEvents = input.events.filter((event) =>
    event.checklistDate === input.monitoringDate
    && input.lifecycle[event.id]?.status !== 'ended'
    && input.lifecycle[event.id]?.status !== 'deleted',
  );
  const eventById = new Map(eligibleEvents.map((event) => [event.id, event]));
  const deviceById = new Map(input.inventory.map((device) => [device.id, device]));
  const eventIdsByDevice = new Map<string, Set<string>>();
  const jobsByDeviceEvent = new Map<string, string[]>();
  for (const topology of input.topologies) {
    if (!eventById.has(topology.eventId)) continue;
    for (const node of topology.nodes) {
      if (!node.deviceId) continue;
      const ids = eventIdsByDevice.get(node.deviceId) ?? new Set<string>();
      ids.add(topology.eventId);
      eventIdsByDevice.set(node.deviceId, ids);
      if (node.jobIds?.length) jobsByDeviceEvent.set(`${node.deviceId}\0${topology.eventId}`, node.jobIds);
    }
  }
  const result: DailyAlarm[] = [];
  for (const [deviceId, state] of input.monitoring) {
    const relatedIds = [...(eventIdsByDevice.get(deviceId) ?? [])]
      .filter((eventId) => eventById.has(eventId));
    if (relatedIds.length === 0) continue;
    const capability = state.capabilities.alarms;
    if (!capability?.lastSuccessAt || !capability.observation?.alarms) continue;
    for (const alarm of capability.observation.alarms) {
      const device = deviceById.get(deviceId);
      if (!device) continue;
      const verifiedJobs = [...new Set(relatedIds.flatMap((eventId) => jobsByDeviceEvent.get(`${deviceId}\0${eventId}`) ?? []))];
      result.push({
        id: `${deviceId}\0${alarm.id}`,
        deviceId,
        deviceName: device.displayName,
        site: device.site,
        severity: alarm.severity,
        message: alarm.message,
        jobName: verifiedJobs.length === 1 ? verifiedJobs[0] : null,
        observedAt: alarm.observedAt ?? capability.observedAt,
        freshness: capability.freshness === 'stale' ? 'stale' : 'fresh',
        relatedEvents: relatedIds.flatMap((eventId) => {
          const event = eventById.get(eventId);
          return event ? [{ id: event.id, title: event.title }] : [];
        }),
      });
    }
  }
  return result.sort((left, right) => severityRank(right.severity) - severityRank(left.severity)
    || (right.observedAt ?? '').localeCompare(left.observedAt ?? '')
    || left.deviceId.localeCompare(right.deviceId)
    || left.id.localeCompare(right.id));
}

function severityRank(severity: DailyAlarm['severity']) {
  return severity === 'critical' ? 2 : 1;
}
