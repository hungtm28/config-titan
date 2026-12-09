import { NextResponse } from 'next/server';
import { authorizeDriveRequest, unauthorizedDriveResponse } from '@/modules/live-event-topology/adapters/google-drive-xlsx/drive-api-security';
import { loadDeviceInventory } from '@/modules/device-inventory/server/inventory-loader';
import { driveSyncManager } from '@/modules/live-event-topology/server/drive-sync-manager';
import { resolveDeviceCandidate } from '@/modules/device-inventory/application/resolver';
import { logicalNeaGroup } from '@/modules/device-inventory/application/logical-groups';

export async function GET(request: Request) {
  if (!authorizeDriveRequest(request, 'viewer')) return unauthorizedDriveResponse();
  const result = await loadDeviceInventory();
  if (!result.configured) {
    return NextResponse.json(result);
  }
  const events = driveSyncManager().getSnapshot()?.events ?? [];
  const hnEvents = events.filter((event) => event.site === 'HN');
  const allocationResults = hnEvents.flatMap((event) =>
    event.allocations
      .filter((allocation) => allocation.kind === 'device')
      .flatMap((allocation) => allocation.deviceCandidates.map((candidate) => {
        const resolution = resolveDeviceCandidate(event, allocation, candidate, result.document.devices);
        return {
          eventId: event.id,
          allocationId: allocation.id,
          role: allocation.role,
          block: allocation.rawRole,
          branch: allocation.branch,
          eventSite: event.site,
          deviceSite: resolution.deviceSite,
          status: resolution.status,
          reason: resolution.reason,
          evidence: resolution.evidence,
          logicalGroup: logicalNeaGroup(event, allocation, result.document.devices, resolution),
        };
      })),
  );
  const resolutionSummary = {
    snapshotId: driveSyncManager().getSnapshot()?.revision ?? null,
    hnEvents: hnEvents.length,
    deviceAllocations: allocationResults.length,
    resolved: allocationResults.filter((item) => item.status === 'resolved').length,
    unresolved: allocationResults.filter((item) => item.status === 'unresolved').length,
    ambiguous: allocationResults.filter((item) => item.status === 'ambiguous').length,
    outOfScope: allocationResults.filter((item) => item.status === 'out-of-scope').length,
    physicalOnly: allocationResults.filter((item) => item.status === 'physical-only').length,
    logicalSignal: allocationResults.filter((item) => item.status === 'logical-signal').length,
    logicalGroup: allocationResults.filter((item) => item.status === 'logical-group').length,
    reasons: [...allocationResults
      .filter((item) => item.status !== 'resolved')
      .reduce((counts, item) => counts.set(item.reason, (counts.get(item.reason) ?? 0) + 1), new Map<string, number>())]
      .map(([reason, count]) => ({ reason, count })),
    physicalResolutionRate: 0,
    classificationCoverage: 0,
  };
  const totalAllocations = allocationResults.length;
  const eligiblePhysical = totalAllocations
    - resolutionSummary.physicalOnly
    - resolutionSummary.logicalSignal
    - resolutionSummary.logicalGroup
    - resolutionSummary.outOfScope;
  const recognized = totalAllocations - resolutionSummary.unresolved - resolutionSummary.ambiguous;
  resolutionSummary.physicalResolutionRate = eligiblePhysical > 0
    ? resolutionSummary.resolved / eligiblePhysical
    : 0;
  resolutionSummary.classificationCoverage = totalAllocations > 0 ? recognized / totalAllocations : 0;
  const unresolvedBreakdown = [...allocationResults
    .filter((item) => item.status === 'unresolved')
    .reduce((counts, item) => {
      const key = `${item.role}|${item.branch}|${item.reason}`;
      const current = counts.get(key) ?? { role: item.role, branch: item.branch, block: item.block, reason: item.reason, count: 0 };
      current.count += 1;
      counts.set(key, current);
      return counts;
    }, new Map<string, { role: string; branch: string; block: string; reason: string; count: number }>()).values()]
    .sort((left, right) => right.count - left.count);
  const related = Object.fromEntries(result.document.devices.map((device) => {
    const eventRefs = events.flatMap((event) => event.allocations.flatMap((allocation) => {
      const matches = allocation.deviceCandidates.filter((candidate) =>
        resolveDeviceCandidate(event, allocation, candidate, result.document.devices).device?.id === device.id,
      );
      if (matches.length === 0) return [];
      return [{
        eventId: event.id,
        title: event.title,
        checklistDate: event.checklistDate,
        jobs: allocation.jobCandidates.map((job) => job.name),
        channels: allocation.channelNames ?? [],
        outputReferences: allocation.outputReferences ?? [],
      }];
    }));
    return [device.id, eventRefs];
  }));
  return NextResponse.json({
    configured: true,
    source: result.document.source,
    counts: {
      total: result.document.devices.length,
      hn: result.document.devices.filter((device) => device.site === 'HN').length,
      hcm: result.document.devices.filter((device) => device.site === 'HCM').length,
    },
    devices: result.document.devices,
    related,
    resolutionSummary,
    unresolvedBreakdown,
    logicalGroups: allocationResults.flatMap((item) => item.logicalGroup ? [item.logicalGroup] : []),
  });
}
