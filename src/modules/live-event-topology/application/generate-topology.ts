import type { DeviceRole, Event, GeneratedTopology, TopologyNode, TopologyTemplate } from '../domain/models';
import { topologyTemplates } from '../domain/template-rules';
import { resolveDeviceCandidate } from '../../device-inventory/application/resolver';
import type { DeviceInventoryEntry } from '../../device-inventory/domain/models';
import { managementUrl } from '../../device-inventory/application/management-url';

export const roleSequence: DeviceRole[] = ['signal-source', 'contribution', 'decoder', 'processor', 'encoder', 'transcoder', 'origin', 'distribution', 'unknown'];

export function selectTopologyTemplate(event: Event, templates = topologyTemplates): TopologyTemplate | undefined {
  return templates.find((template) => template.matchKinds.includes(event.contributionType));
}

function nodeIdentity(eventId: string, role: DeviceRole, branch: string, site: string, candidate: Event['allocations'][number]['deviceCandidates'][number]) {
  const material = `${eventId}|${site}|${role}|${branch}|${candidate.deviceId ?? `${candidate.managementIp ?? ''}:${candidate.name}`}`;
  let hash = 0x811c9dc5;
  for (const char of material) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function digest(value: string) {
  let hash = 0x811c9dc5;
  for (const char of value) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function generateTopology(event: Event, generatedAt: string, inventory: readonly DeviceInventoryEntry[] = []): GeneratedTopology {
  const template = selectTopologyTemplate(event);
  const allocations = event.allocations.filter((allocation) =>
    allocation.deviceCandidates.length > 0 && allocation.role !== 'unknown',
  );
  const candidateNodes: TopologyNode[] = allocations.flatMap((allocation) =>
    allocation.deviceCandidates.map((candidate) => {
      const resolution = inventory.length > 0
        ? resolveDeviceCandidate(event, allocation, candidate, inventory)
        : undefined;
      const stableIdentity = nodeIdentity(event.id, allocation.role, allocation.branch, candidate.site ?? event.site, candidate);
      const semanticKey = `${allocation.role}:${allocation.branch}:${stableIdentity}`;
      return {
        id: `${event.id}:${semanticKey}`,
        eventId: event.id,
        semanticKey,
        role: allocation.role,
        kind: allocation.kind,
        label: resolution?.device?.displayName ?? candidate.name,
        signalReference: allocation.kind === 'signal-source' ? candidate.name : undefined,
        protocol: allocation.kind === 'signal-source'
          ? /srt/i.test(candidate.name)
            ? 'srt'
            : /udp/i.test(candidate.name) || /^(?:22[4-9]|23\d)\./.test(candidate.name)
              ? 'udp'
              : 'other'
          : undefined,
        port: allocation.kind === 'signal-source' ? Number(candidate.name.match(/:(\d+)(?:\D|$)/)?.[1]) || undefined : undefined,
        vlan: allocation.kind === 'signal-source' ? candidate.name.startsWith('9.') ? 62 : candidate.name.startsWith('10.') ? 50 : undefined : undefined,
        deviceId: resolution?.device?.id ?? candidate.deviceId,
        managementIp: resolution?.device?.managementAddress ?? candidate.managementIp,
        managementUrl: resolution?.device ? managementUrl(resolution.device) : undefined,
        site: resolution?.device?.site ?? candidate.site ?? event.site,
        jobId: allocation.jobCandidates[0]?.name,
        jobIds: allocation.jobCandidates.length > 0
          ? allocation.jobCandidates.map((job) => job.name)
          : undefined,
        channelNames: allocation.channelNames,
        outputReferences: allocation.outputReferences,
        branch: allocation.branch,
        origin: 'generated',
        evidence: allocation.sourceCoordinate,
        connectionConfidence: resolution?.status === 'resolved' ? 'verified' : 'inferred',
        verificationState: 'unverified',
        stateSource: 'none',
        state: 'unknown',
        placeholder: false,
        resolutionStatus: resolution?.status,
        resolutionReason: resolution?.reason,
        resolutionEvidence: resolution?.evidence,
        eventSite: event.site,
        deviceSiteEvidence: resolution?.siteEvidence,
      };
    }),
  );

  const nodes = [...candidateNodes.reduce((grouped, node) => {
    const key = node.deviceId ?? node.id;
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, node);
      return grouped;
    }
    grouped.set(key, {
      ...existing,
      channelNames: [...new Set([...(existing.channelNames ?? []), ...(node.channelNames ?? [])])],
      outputReferences: [...new Map([...(existing.outputReferences ?? []), ...(node.outputReferences ?? [])].map((item) => [`${item.reference}:${item.vlan ?? ''}`, item])).values()],
      jobIds: [...new Set([...(existing.jobIds ?? []), ...(node.jobIds ?? [])])],
    });
    return grouped;
  }, new Map<string, TopologyNode>()).values()];

  let ambiguousConnections = 0;
  const jobsOverlap = (from: TopologyNode, to: TopologyNode) =>
    Boolean(from.jobIds?.some((job) => to.jobIds?.includes(job)));
  const hasReferenceEvidence = (from: TopologyNode, to: TopologyNode) =>
    Boolean(from.signalReference || to.signalReference) && from.site === to.site;
  const edges = roleSequence.slice(0, -1).flatMap((fromRole, roleIndex) => {
    const fromNodes = nodes.filter((node) => node.role === fromRole);
    const nextRole = roleSequence.slice(roleIndex + 1).find((role) => nodes.some((node) => node.role === role));
    if (!nextRole || fromNodes.length === 0) return [];
    const toNodes = nodes.filter((node) => node.role === nextRole);
    const pairs = fromNodes.flatMap((from) => toNodes
      .filter((to) => {
        if (from.resolutionStatus === 'logical-group' || to.resolutionStatus === 'logical-group') return false;
        const branchCompatible = from.branch === 'unknown' || to.branch === 'unknown' || from.branch === to.branch;
        if (!branchCompatible) return false;
        if (from.site !== to.site
          && from.resolutionStatus !== 'resolved'
          && to.resolutionStatus !== 'resolved') return false;
        if (jobsOverlap(from, to) || hasReferenceEvidence(from, to)) return true;
        return fromNodes.length === 1 || toNodes.length === 1;
      })
      .map((to) => ({ from, to })));
    if (fromNodes.length > 1 && toNodes.length > 1 && pairs.length < Math.max(fromNodes.length, toNodes.length)) {
      ambiguousConnections += 1;
    }
    return pairs.map(({ from, to }, index) => ({
      id: `${event.id}:edge:${from.id}:${to.id}:${index}`,
      eventId: event.id,
      semanticKey: `${from.role}->${to.role}:${index}`,
      from: from.id,
      to: to.id,
      origin: 'generated' as const,
      evidence: 'Checklist planning sequence',
      connectionConfidence: 'inferred' as const,
      verificationState: 'unverified' as const,
      stateSource: 'none',
      state: 'unknown' as const,
      placeholder: false,
    }));
  });

  const jobNames = event.allocations.flatMap((allocation) => allocation.jobCandidates.map((job) => job.name));
  const allocationRevision = event.allocations
    .map((allocation) => `${allocation.role}:${allocation.branch}:${allocation.deviceCandidates.map((device) => `${device.name}:${device.managementIp ?? ''}`).join(',')}`)
    .join('|');
  return {
    eventId: event.id,
    eventIdentityKey: event.identityKey,
    templateId: template?.id ?? null,
    generatedAt,
    revision: `${event.sourceFingerprint}:mapped-v3:${digest(allocationRevision)}`,
    nodes,
    edges,
    warnings: [
      ...(nodes.length === 0 ? ['No device allocation found for this event.'] : []),
      ...(jobNames.length === 0 && nodes.length > 0 ? ['Job not identified; device allocation is still available.'] : []),
      ...(ambiguousConnections > 0 ? ['Connection mapping is ambiguous; inferred all-to-all edges were not generated.'] : []),
    ],
  };
}
