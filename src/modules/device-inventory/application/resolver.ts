import type { DeviceCandidate, Event, EventAllocation } from '../../live-event-topology/domain/models';
import type { DeviceInventoryEntry, DeviceResolution } from '../domain/models';

function suffix(address: string | null | undefined) {
  const match = address?.match(/^(?:\d{1,3}\.){3}(\d{1,3})$/);
  return match ? match[1] : undefined;
}

function normalized(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function allocationSite(event: Event, candidate: DeviceCandidate) {
  return candidate.site && candidate.site !== 'unknown' ? candidate.site : event.site;
}

function siteEvidence(candidate: DeviceCandidate): DeviceResolution['siteEvidence'] {
  if (candidate.siteEvidence) return candidate.siteEvidence;
  if (candidate.managementIp && candidate.deviceId === `${candidate.site}:${candidate.managementIp}`) {
    return 'inherited';
  }
  return candidate.site && candidate.site !== 'unknown' ? 'explicit' : 'inherited';
}

function exactControlAddress(value?: string) {
  if (!value) return false;
  const first = Number(value.split('.')[0]);
  return Number.isInteger(first) && first >= 0 && first <= 239 && first < 224;
}

function safeSuffix(candidate: DeviceCandidate, block?: DeviceInventoryEntry['block']) {
  if (candidate.managementIp) {
    if (!exactControlAddress(candidate.managementIp)) return undefined;
    return suffix(candidate.managementIp);
  }
  const match = block === 'decoder'
    ? candidate.name.match(/^(?:De|Decoder)\s+(\d{2,3})(?:\D|$)/i)
    : block === 'gateway'
      ? candidate.name.match(/^GW\s*(\d{2,3})(?:\D|$)/i)
      : candidate.name.match(/^TITAN\s+(\d{2,3})(?:\D|$)/i);
  return match && Number(match[1]) <= 255 ? match[1] : undefined;
}

function blockForAllocation(allocation: EventAllocation): DeviceInventoryEntry['block'] | undefined {
  if (allocation.role === 'contribution') return 'gateway';
  if (allocation.role === 'decoder') return 'decoder';
  if (allocation.role === 'encoder') return 'encoder';
  if (allocation.role === 'transcoder') return 'transcoder';
  if (allocation.role === 'origin') return 'nea-live';
  return undefined;
}

export function resolveDeviceCandidate(
  event: Event,
  allocation: EventAllocation,
  candidate: DeviceCandidate,
  inventory: readonly DeviceInventoryEntry[],
): DeviceResolution {
  const evidenceSite = siteEvidence(candidate);
  const eventSite = event.site === 'HCM' ? 'HCM' : 'HN';
  const explicitDeviceSite = candidate.site && candidate.site !== 'unknown' ? candidate.site : undefined;
  const sourceText = `${allocation.rawRole} ${allocation.sourceCoordinate.columnName ?? ''}`;
  if (/kumo|cabin/i.test(`${sourceText} ${candidate.name}`)) {
    return {
      status: 'physical-only',
      reason: 'KUMO marker found in Checklist role/column evidence; excluded from monitoring inventory.',
      evidence: [allocation.rawRole, allocation.sourceCoordinate.columnName ?? ''].filter(Boolean),
      eventSite,
      deviceSite: explicitDeviceSite,
      siteEvidence: evidenceSite,
      candidates: [],
    };
  }
  if (/nimble|thiết bị/i.test(sourceText) && allocation.role === 'signal-source' && !candidate.managementIp) {
    return {
      status: 'logical-signal',
      reason: 'Nimble/signal column has no verified physical device evidence.',
      evidence: [allocation.rawRole],
      eventSite,
      deviceSite: explicitDeviceSite,
      siteEvidence: evidenceSite,
      candidates: [],
    };
  }
  if (allocation.kind === 'signal-source') {
    return {
      status: /nimble|thiết bị|source/i.test(sourceText)
        ? 'logical-signal'
        : 'out-of-scope',
      reason: 'Logical signal source is not a physical monitoring device.',
      evidence: [allocation.rawRole],
      eventSite,
      deviceSite: explicitDeviceSite,
      siteEvidence: evidenceSite,
      candidates: [],
    };
  }
  const block = blockForAllocation(allocation);
  const site = allocationSite(event, candidate);
  const inheritedSite = evidenceSite === 'inherited';
  if (block === 'nea-live' && !candidate.managementIp && /^nea[- /\s]*live?$/i.test(candidate.name)) {
    const channels = allocation.jobCandidates.map((job) => job.name).filter(Boolean);
    return {
      status: 'logical-group',
      reason: channels.length
        ? 'NEA-Live channel evidence exists without a verified physical device association.'
        : 'NEA-Live logical group is missing channel identity.',
      evidence: [allocation.rawRole, ...channels],
      eventSite,
      deviceSite: explicitDeviceSite,
      siteEvidence: evidenceSite,
      candidates: inventory.filter((device) => device.block === 'nea-live'),
    };
  }
  if (!block || site === 'unknown') {
    return baseUnresolved(eventSite, explicitDeviceSite, evidenceSite, 'Insufficient block or site context.', [allocation.rawRole]);
  }
  if (site === 'HCM' && (block === 'decoder' || block === 'encoder')) {
    return { status: 'out-of-scope', reason: 'HCM Decoder/Encoder is outside the active inventory scope.', evidence: [allocation.rawRole], eventSite, deviceSite: site, siteEvidence: evidenceSite, candidates: [] };
  }
  const exact = candidate.managementIp
    ? inventory.filter((device) =>
        device.block === block
        && device.managementAddress === candidate.managementIp,
      )
    : [];
  if (exact.length === 1 && (exact[0].site === site || isBackupCrossSite(allocation, sourceText) && inheritedSite)) {
    const exactDevice = exact[0];
    return resolved(exactDevice, 'Exact management address match.', ['Exact management address', allocation.rawRole], eventSite, exactDevice.site, evidenceSite, exact);
  }
  const alias = normalized(candidate.name);
  const aliases = inventory.filter((device) =>
    device.site === site
    && device.block === block
    && (device.aliases ?? []).some((value) => normalized(value) === alias),
  );
  if (aliases.length === 1) return resolved(aliases[0], 'Explicit alias match.', [`Alias: ${candidate.name}`, allocation.rawRole], eventSite, site, evidenceSite, aliases);
  const candidateSuffix = safeSuffix(candidate, block);
  if (!candidateSuffix) {
    return baseUnresolved(eventSite, explicitDeviceSite, evidenceSite, 'No exact address, explicit alias, or safe management suffix.', [candidate.name, allocation.rawRole]);
  }
  const isCrossSiteBackup = isBackupCrossSite(allocation, sourceText);
  const targetSite = isCrossSiteBackup && evidenceSite === 'inherited' ? 'HCM' : site;
  if (isCrossSiteBackup && evidenceSite === 'explicit' && site !== 'HCM') {
    return baseUnresolved(eventSite, site, evidenceSite, 'Explicit Device Site conflicts with cross-site HCM Backup evidence.', [allocation.rawRole, candidate.managementIp ?? candidate.name]);
  }

  function isBackupCrossSite(allocation: EventAllocation, sourceText: string) {
    return allocation.role === 'transcoder'
      && allocation.branch === 'backup'
      && /backup|\bbk\b/i.test(sourceText);
  }
  const contextual = inventory.filter((device) =>
    device.site === targetSite
    && device.block === block
    && suffix(device.managementAddress) === candidateSuffix,
  );
  if (contextual.length === 1) {
    return resolved(
      contextual[0],
      targetSite !== site
        ? 'Verified suffix and Backup evidence overrode inherited Event Site to HCM.'
        : 'Management suffix resolved within site and block context.',
      [`Suffix: ${candidateSuffix}`, allocation.rawRole, targetSite !== site ? 'Inherited Event Site overridden' : ''],
      eventSite,
      targetSite,
      evidenceSite,
      contextual,
    );
  }
  if (contextual.length > 1) {
    return { status: 'ambiguous', reason: 'Multiple physical devices match the site/block/suffix context.', evidence: [`Suffix: ${candidateSuffix}`, allocation.rawRole], eventSite, deviceSite: targetSite, siteEvidence: evidenceSite, candidates: contextual };
  }
  return baseUnresolved(eventSite, targetSite, evidenceSite, `No ${candidate.managementIp ? 'exact address' : 'inventory suffix'} match for verified context${candidateSuffix ? ` (${candidateSuffix})` : ''}.`, [allocation.rawRole, candidate.managementIp ?? candidate.name]);
}

function resolved(
  device: DeviceInventoryEntry,
  reason: string,
  evidence: string[],
  eventSite: 'HN' | 'HCM',
  deviceSite: 'HN' | 'HCM',
  siteEvidence: DeviceResolution['siteEvidence'],
  candidates: DeviceInventoryEntry[],
): DeviceResolution {
  return { status: 'resolved', device, reason, evidence: evidence.filter(Boolean), eventSite, deviceSite, siteEvidence, candidates };
}

function baseUnresolved(
  eventSite: 'HN' | 'HCM',
  deviceSite: 'HN' | 'HCM' | undefined,
  siteEvidence: DeviceResolution['siteEvidence'],
  reason: string,
  evidence: string[],
): DeviceResolution {
  return { status: 'unresolved', reason, evidence: evidence.filter(Boolean), eventSite, deviceSite, siteEvidence, candidates: [] };
}
