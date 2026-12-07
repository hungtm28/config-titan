import type { DeviceInventoryEntry } from '../../device-inventory/domain/models';
import type { Event } from '../../live-event-topology/domain/models';
import type { MonitoringCapabilityGroup, MonitoringPolicy, MonitoringPolicyInput } from '../domain/models';

export interface ActiveDeviceAllocation {
  deviceId: string;
  eventId: string;
  status: 'active' | 'ended' | 'deleted';
}

export const defaultIntervals: Record<MonitoringCapabilityGroup, number> = {
  reachability: 30_000,
  resources: 30_000,
  alarms: 15_000,
  jobs: 30_000,
  channels: 30_000,
  'input-output': 30_000,
  identity: 6 * 60 * 60_000,
  redundancy: 30_000,
  temperature: Number.POSITIVE_INFINITY,
};

export function buildMonitoringPolicies(
  inventory: readonly DeviceInventoryEntry[],
  activeAllocations: readonly ActiveDeviceAllocation[],
  intervals = defaultIntervals,
): MonitoringPolicy[] {
  const eventsByDevice = new Map<string, Set<string>>();
  for (const allocation of activeAllocations) {
    if (allocation.status !== 'active') continue;
    const events = eventsByDevice.get(allocation.deviceId) ?? new Set<string>();
    events.add(allocation.eventId);
    eventsByDevice.set(allocation.deviceId, events);
  }
  const policies: MonitoringPolicy[] = [];
  for (const device of inventory) {
    const providerId = device.monitoringProvider;
    if (!providerId || !device.monitoringEnabled || device.monitoringScope === 'disabled' || device.monitoringScope === 'physical-only') continue;
    const activeEventIds = [...(eventsByDevice.get(device.id) ?? [])].sort();
    if (device.site === 'HCM' && device.monitoringScope === 'event-driven' && activeEventIds.length === 0) {
      policies.push({
        ...policyBase(device, providerId, intervals),
        mode: 'not-monitored' as const,
        activeEventIds,
      });
      continue;
    }
    policies.push({
      ...policyBase(device, providerId, intervals),
      mode: device.monitoringScope,
      activeEventIds,
    });
  }
  return policies;
}

function policyBase(
  device: DeviceInventoryEntry,
  providerId: string,
  intervals: Record<MonitoringCapabilityGroup, number>,
): Omit<MonitoringPolicy, 'mode' | 'activeEventIds'> {
  const capabilities: MonitoringCapabilityGroup[] = [
    'identity',
    'reachability',
    'alarms',
    ...(device.block === 'nea-live' ? ['channels' as const] : ['resources' as const, 'jobs' as const, 'input-output' as const, 'redundancy' as const]),
  ];
  return {
    deviceId: device.id,
    providerId,
    site: device.site,
    capabilities,
    intervalsMs: Object.fromEntries(capabilities.map((capability) => [capability, intervals[capability]])),
  };
}

export function verifiedActiveAllocations(
  events: readonly Event[],
  lifecycle: Record<string, { status: 'active' | 'ended' | 'deleted' }> = {},
): ActiveDeviceAllocation[] {
  const result: ActiveDeviceAllocation[] = [];
  for (const event of events) {
    const status = lifecycle[event.id]?.status ?? 'active';
    for (const allocation of event.allocations) {
      for (const candidate of allocation.deviceCandidates) {
        if (candidate.deviceId && candidate.confidence === 'verified') {
          result.push({ deviceId: candidate.deviceId, eventId: event.id, status });
        }
      }
    }
  }
  return result;
}
