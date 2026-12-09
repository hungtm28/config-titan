import type { Event, EventAllocation, JobCandidate } from '../../live-event-topology/domain/models';
import type { DeviceInventoryEntry, DeviceResolution, LogicalDeviceGroup } from '../domain/models';

function channelIdentity(job: JobCandidate) {
  return job.id?.trim() || null;
}

export function logicalNeaGroup(
  event: Event,
  allocation: EventAllocation,
  inventory: readonly DeviceInventoryEntry[],
  resolution: DeviceResolution,
): LogicalDeviceGroup | undefined {
  if (resolution.status !== 'logical-group') return undefined;
  const channelName = allocation.jobCandidates.find((job) => job.name.trim())?.name.trim() ?? null;
  const channelId = allocation.jobCandidates.map(channelIdentity).find(Boolean) ?? null;
  const sourceEvidence = `${allocation.rawRole}|${allocation.sourceCoordinate.worksheet}:${allocation.sourceCoordinate.row}`;
  return {
    id: `logical:${event.id}:${allocation.id}:nea-live`,
    eventId: event.id,
    logicalRole: 'nea-live',
    channelName,
    channelIdentity: channelId,
    sourceEvidence,
    candidatePhysicalDeviceIds: inventory.filter((device) => device.block === 'nea-live').map((device) => device.id),
    verifiedPhysicalDeviceIds: [],
    associationState: channelName || channelId ? 'pending-discovery' : 'missing-channel-identity',
    resolutionReason: resolution.reason,
  };
}
