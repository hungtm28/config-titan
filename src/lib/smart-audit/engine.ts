import { compareStandardProfileJobs } from '../standard-profiles/compare';
import type {
  AudioTrackSnapshot,
  AudioVariantSnapshot,
  FormatConfigurationSnapshot,
  MuxerProfileSnapshot,
  ProfileField,
  StandardProfileJob,
  VideoTrackSnapshot,
  VideoVariantSnapshot,
} from '../standard-profiles/types';
import type {
  AuditCategories,
  AuditCoverage,
  AuditInputs,
  AuditReport,
  AuditRow,
  AuditStatus,
  ManualAuditMapping,
} from './types';

type Entity<T> = {
  value: T;
  id: string;
  index: number;
  parentId?: string;
};

type EntityPair<T> = {
  source: Entity<T>;
  reference: Entity<T>;
};

type EntityMatch<T> = {
  pairs: EntityPair<T>[];
  unmatchedSource: Entity<T>[];
  unmatchedReference: Entity<T>[];
  ambiguousSource: Entity<T>[];
  ambiguousReference: Entity<T>[];
};

const EMPTY_SUMMARY: AuditReport['summary'] = {
  PASS: 0,
  MISMATCH: 0,
  MISSING: 0,
  EXTRA: 0,
  UNKNOWN: 0,
  'NOT APPLICABLE': 0,
  UNMATCHED: 0,
  AMBIGUOUS: 0,
  INSPECTED: 0,
};

const PARAMETER_CATEGORIES: Record<string, AuditRow['category']> = {
  videoTrackCount: 'video',
  audioTrackCount: 'audio',
  codec: 'video',
  bitrate: 'video',
  rateControlMode: 'video',
  rateControl: 'video',
  frameType: 'video',
  gopSize: 'video',
  frameRate: 'video',
  frameRateNumerator: 'video',
  frameRateDenominator: 'video',
  resolution: 'video',
  baseResolution: 'video',
  width: 'video',
  height: 'video',
  bFrameMinimum: 'video',
  bFrameMaximum: 'video',
  bFrameHierarchical: 'video',
  videoQuality: 'video',
  cpuTuning: 'video',
  interlaceProgressive: 'video',
  pid: 'other',
  bitrateMode: 'video',
  logoEnabled: 'other',
  language: 'audio',
  'AACParameters.BitRate': 'audio',
  'AACParameters.Bitrates': 'audio',
  'DolbyParameters.BitRate': 'audio',
  'DolbyParameters.Bitrates': 'audio',
  'MPEGL2Parameters.BitRate': 'audio',
  'MPEGL2Parameters.Bitrates': 'audio',
  'MPEGHParameters.BitRate': 'audio',
  'PassthroughParameters.RateControl.MaximumBitrate': 'audio',
  'DolbyPassthroughParameters.RateControl.MaximumBitrate': 'audio',
  profileName: 'output',
  outputType: 'output',
  formatConfigurationType: 'output',
  programNumber: 'output',
  tsBitrate: 'output',
  hlsLayout: 'output',
  disabled: 'output',
  insertDvbAuPackets: 'output',
  videoMappingCount: 'output',
  audioMappingCount: 'output',
  muxerProfileCount: 'output',
  drmEnabled: 'other',
};

function isKnown(field: ProfileField | undefined): field is Extract<ProfileField, { status: 'known' }> {
  return field?.status === 'known';
}

function fieldIdentity(field: ProfileField | undefined): string | undefined {
  return isKnown(field) ? JSON.stringify(field.value) : undefined;
}

function getName(job: StandardProfileJob): string {
  return isKnown(job.name) && typeof job.name.value === 'string'
    ? job.name.value
    : isKnown(job.templateName) && typeof job.templateName.value === 'string'
      ? job.templateName.value
      : `Job ${job.index + 1}`;
}

function makeEntity<T extends { id: string; index: number }>(
  value: T,
  parentId?: string,
): Entity<T> {
  return {
    value,
    id: parentId ? `${parentId}/${value.id}` : value.id,
    index: value.index,
    parentId,
  };
}

function groupBy<T>(items: Entity<T>[], key: (item: Entity<T>) => string | undefined): Map<string, Entity<T>[]> {
  const groups = new Map<string, Entity<T>[]>();
  for (const item of items) {
    const identity = key(item);
    if (!identity) continue;
    const group = groups.get(identity);
    if (group) group.push(item);
    else groups.set(identity, [item]);
  }
  return groups;
}

function matchEntities<T>(
  sourceValues: Entity<T>[],
  referenceValues: Entity<T>[],
  identityTiers: Array<(item: Entity<T>) => string | undefined>,
  manualMappings: Array<{ sourceEntityId: string; referenceEntityId: string }> = [],
): EntityMatch<T> {
  const remainingSource = new Map(sourceValues.map((item) => [item.id, item]));
  const remainingReference = new Map(referenceValues.map((item) => [item.id, item]));
  const pairs: EntityPair<T>[] = [];

  for (const mapping of manualMappings) {
    const source = remainingSource.get(mapping.sourceEntityId);
    const reference = remainingReference.get(mapping.referenceEntityId);
    if (!source || !reference) {
      throw new Error('Manual mapping points to a missing or already paired entity.');
    }
    pairs.push({ source, reference });
    remainingSource.delete(source.id);
    remainingReference.delete(reference.id);
  }

  for (const identity of identityTiers) {
    const sourceGroups = groupBy([...remainingSource.values()], identity);
    const referenceGroups = groupBy([...remainingReference.values()], identity);
    for (const [key, sources] of sourceGroups) {
      const references = referenceGroups.get(key);
      if (sources.length !== 1 || references?.length !== 1) continue;
      const [source] = sources;
      const [reference] = references;
      pairs.push({ source, reference });
      remainingSource.delete(source.id);
      remainingReference.delete(reference.id);
    }
  }

  if (
    pairs.length === 0 &&
    sourceValues.length === 1 &&
    referenceValues.length === 1 &&
    remainingSource.size === 1 &&
    remainingReference.size === 1
  ) {
    const source = [...remainingSource.values()][0];
    const reference = [...remainingReference.values()][0];
    pairs.push({ source, reference });
    remainingSource.delete(source.id);
    remainingReference.delete(reference.id);
  }

  const ambiguousSource = new Set<string>();
  const ambiguousReference = new Set<string>();
  for (const identity of identityTiers) {
    const sourceGroups = groupBy([...remainingSource.values()], identity);
    const referenceGroups = groupBy([...remainingReference.values()], identity);
    for (const [key, sources] of sourceGroups) {
      const references = referenceGroups.get(key);
      if (references && references.length > 0) {
        sources.forEach((source) => ambiguousSource.add(source.id));
        references.forEach((reference) => ambiguousReference.add(reference.id));
      }
    }
  }

  return {
    pairs,
    unmatchedSource: [...remainingSource.values()].filter((item) => !ambiguousSource.has(item.id)),
    unmatchedReference: [...remainingReference.values()].filter((item) => !ambiguousReference.has(item.id)),
    ambiguousSource: [...remainingSource.values()].filter((item) => ambiguousSource.has(item.id)),
    ambiguousReference: [...remainingReference.values()].filter((item) => ambiguousReference.has(item.id)),
  };
}

function uniqueFieldIdentity(item: Entity<{ parameters: Record<string, ProfileField> }>, key: string): string | undefined {
  return fieldIdentity(item.value.parameters[key]);
}

function videoTrackIdentities(): Array<(item: Entity<VideoTrackSnapshot>) => string | undefined> {
  return [
    (item) => uniqueFieldIdentity(item, 'pid'),
    (item) => uniqueFieldIdentity(item, 'streamIdentifier'),
    (item) => {
      const codecs = item.value.variants
        .map((variant) => fieldIdentity(variant.parameters.codec))
        .filter((codec): codec is string => Boolean(codec))
        .sort();
      return codecs.length ? `codecs:${JSON.stringify(codecs)};variants:${item.value.variants.length}` : undefined;
    },
  ];
}

function audioTrackIdentities(): Array<(item: Entity<AudioTrackSnapshot>) => string | undefined> {
  return [
    (item) => uniqueFieldIdentity(item, 'pid'),
    (item) => uniqueFieldIdentity(item, 'streamIdentifier'),
    (item) => {
      const codec = fieldIdentity(item.value.parameters.codec);
      const language = fieldIdentity(item.value.parameters.language);
      return codec || language
        ? `codec:${codec ?? ''};language:${language ?? ''};variants:${item.value.variants.length}`
        : undefined;
    },
  ];
}

function videoVariantIdentities(): Array<(item: Entity<VideoVariantSnapshot>) => string | undefined> {
  return [
    (item) => fieldIdentity(item.value.parameters.variantPid),
    (item) => {
      const codec = fieldIdentity(item.value.parameters.codec);
      const mode = fieldIdentity(item.value.parameters.rateControlMode);
      const frameRate = fieldIdentity(item.value.parameters.frameRate);
      return codec || mode || frameRate
        ? `codec:${codec ?? ''};mode:${mode ?? ''};framerate:${frameRate ?? ''}`
        : undefined;
    },
  ];
}

function audioVariantIdentities(): Array<(item: Entity<AudioVariantSnapshot>) => string | undefined> {
  return [
    (item) => {
      const keys = Object.entries(item.value.parameters)
        .filter(([, field]) => field.status === 'known')
        .map(([key]) => key.split('.')[0])
        .sort();
      return keys.length ? `branches:${JSON.stringify([...new Set(keys)])}` : undefined;
    },
  ];
}

function muxerProfileIdentities(): Array<(item: Entity<MuxerProfileSnapshot>) => string | undefined> {
  return [
    (item) => {
      const type = fieldIdentity(item.value.parameters.formatConfigurationType);
      const program = fieldIdentity(item.value.parameters.programNumber);
      return program ? `type:${type ?? ''};program:${program}` : undefined;
    },
    (item) => {
      const type = fieldIdentity(item.value.parameters.formatConfigurationType);
      const disabled = fieldIdentity(item.value.parameters.disabled);
      const bitrate = fieldIdentity(item.value.parameters.tsBitrate);
      return type || disabled || bitrate ? `type:${type ?? ''};disabled:${disabled ?? ''};bitrate:${bitrate ?? ''}` : undefined;
    },
  ];
}

function formatConfigurationIdentities(): Array<(item: Entity<FormatConfigurationSnapshot>) => string | undefined> {
  return [
    (item) => fieldIdentity(item.value.parameters.formatConfigurationType),
  ];
}

function mappingForManual(
  mappings: ManualAuditMapping[] | undefined,
  entityType: ManualAuditMapping['entityType'],
  sourceJobIndex: number,
  referenceJobIndex: number,
  sourceParentId?: string,
  referenceParentId?: string,
) {
  return (mappings ?? [])
    .filter((mapping) =>
      mapping.entityType === entityType &&
      mapping.sourceJobIndex === sourceJobIndex &&
      mapping.referenceJobIndex === referenceJobIndex &&
      mapping.sourceParentId === sourceParentId &&
      mapping.referenceParentId === referenceParentId)
    .map(({ sourceEntityId, referenceEntityId }) => ({ sourceEntityId, referenceEntityId }));
}

function addRow(
  rows: AuditRow[],
  row: Omit<AuditRow, 'id'>,
): void {
  rows.push({ ...row, id: `audit-${rows.length}` });
}

function compareStatus(expected: ProfileField | undefined, actual: ProfileField | undefined): AuditStatus {
  if (expected?.status === 'unknown' || actual?.status === 'unknown') return 'UNKNOWN';
  if (expected?.status === 'missing' || actual?.status === 'missing' || !expected || !actual) return 'MISSING';
  if (expected.status === 'not-applicable' && actual.status === 'not-applicable') return 'NOT APPLICABLE';
  if (expected.status === 'not-applicable' || actual.status === 'not-applicable') return 'MISMATCH';
  return JSON.stringify(expected.value) === JSON.stringify(actual.value) ? 'PASS' : 'MISMATCH';
}

function emitFields(
  rows: AuditRow[],
  jobName: string,
  jobIndex: number,
  track: string,
  variant: string,
  profile: string,
  entityType: AuditRow['entityType'],
  expected: Record<string, ProfileField> | undefined,
  actual: Record<string, ProfileField>,
  categories: AuditCategories,
  mode: AuditInputs['mode'],
  referenceJobName?: string,
): void {
  const keys = new Set([...Object.keys(expected ?? {}), ...Object.keys(actual)]);
  for (const parameter of keys) {
    if (
      parameter === 'streamIdentifier' ||
      parameter === 'variantPid' ||
      (entityType === 'video-track' && parameter === 'pid')
    ) continue;
    const category = entityType === 'audio-track' && (parameter === 'codec' || parameter === 'pid')
      ? 'audio'
      : PARAMETER_CATEGORIES[parameter] ?? 'other';
    if (!categories[category]) continue;
    const expectedField = expected?.[parameter];
    const actualField = actual[parameter];
    addRow(rows, {
      category,
      jobName,
      referenceJobName,
      jobIndex,
      track,
      variant,
      profile,
      parameter,
      expected: expectedField ?? { status: 'missing' },
      actual: actualField ?? { status: 'missing' },
      status: mode === 'inspect'
        ? actualField?.status === 'known' ? 'INSPECTED'
          : actualField?.status === 'not-applicable' ? 'NOT APPLICABLE'
            : actualField?.status === 'unknown' ? 'UNKNOWN' : 'MISSING'
        : compareStatus(expectedField, actualField),
      entityType,
    });
  }
}

function emitUnpairedEntity<T>(
  rows: AuditRow[],
  entityType: AuditRow['entityType'],
  category: AuditRow['category'],
  jobName: string,
  jobIndex: number,
  track: string,
  variant: string,
  profile: string,
  label: string,
  status: 'MISSING' | 'EXTRA' | 'UNMATCHED' | 'AMBIGUOUS',
): void {
  addRow(rows, {
    category,
    jobName,
    jobIndex,
    track,
    variant,
    profile,
    parameter: label,
    expected: { status: 'missing' },
    actual: { status: 'missing' },
    status,
    entityType,
  });
}

function componentLabel(prefix: string, index: number, field?: ProfileField): string {
  const identity = isKnown(field) ? ` (PID ${String(field.value)})` : '';
  return `${prefix} ${index + 1}${identity}`;
}

function profileLabel(profile: MuxerProfileSnapshot): string {
  const type = profile.parameters.formatConfigurationType;
  const typeName = isKnown(type) ? String(type.value) : 'Format';
  return `${typeName} / Muxer Profile ${profile.index + 1}`;
}

function pairTracks(
  rows: AuditRow[],
  sourceJob: StandardProfileJob,
  referenceJob: StandardProfileJob,
  categories: AuditCategories,
  manualMappings: ManualAuditMapping[] | undefined,
) {
  const sourceVideos = sourceJob.videoTracks.map((track) => makeEntity(track, sourceJob.id));
  const referenceVideos = referenceJob.videoTracks.map((track) => makeEntity(track, referenceJob.id));
  const videoMatch = matchEntities(
    sourceVideos,
    referenceVideos,
    videoTrackIdentities(),
    mappingForManual(manualMappings, 'video-track', sourceJob.index, referenceJob.index),
  );
  const sourceAudios = sourceJob.audioTracks.map((track) => makeEntity(track, sourceJob.id));
  const referenceAudios = referenceJob.audioTracks.map((track) => makeEntity(track, referenceJob.id));
  const audioMatch = matchEntities(
    sourceAudios,
    referenceAudios,
    audioTrackIdentities(),
    mappingForManual(manualMappings, 'audio-track', sourceJob.index, referenceJob.index),
  );
  const videoTrackPairs = new Map<number, number>();
  const videoVariantPairs = new Map<string, string>();
  const audioTrackPairs = new Map<number, number>();
  const audioVariantPairs = new Map<string, string>();

  for (const pair of videoMatch.pairs) {
    videoTrackPairs.set(pair.source.index, pair.reference.index);
    const videoVariants = pair.source.value.variants.map((variant) => makeEntity(variant, pair.source.id));
    const referenceVariants = pair.reference.value.variants.map((variant) => makeEntity(variant, pair.reference.id));
    const variantMatch = matchEntities(
      videoVariants,
      referenceVariants,
      videoVariantIdentities(),
      mappingForManual(
        manualMappings,
        'video-variant',
        sourceJob.index,
        referenceJob.index,
        pair.source.id,
        pair.reference.id,
      ),
    );
    for (const variantPair of variantMatch.pairs) {
      videoVariantPairs.set(
        `${pair.source.index}:${variantPair.source.index}`,
        `${pair.reference.index}:${variantPair.reference.index}`,
      );
      emitFields(
        rows,
        getName(sourceJob),
        sourceJob.index,
        componentLabel('Video Track', pair.source.index, pair.source.value.parameters.pid),
        componentLabel('Variant', variantPair.source.index, variantPair.source.value.parameters.variantPid),
        '',
        'video-variant',
        variantPair.reference.value.parameters,
        variantPair.source.value.parameters,
        categories,
        'current-template',
        getName(referenceJob),
      );
    }
    const unmatchedVideoVariants = variantMatch.unmatchedSource.length > 0 &&
      variantMatch.unmatchedReference.length > 0;
    for (const item of variantMatch.unmatchedSource) {
      emitUnpairedEntity(rows, 'video-variant', 'video', getName(sourceJob), sourceJob.index,
        componentLabel('Video Track', pair.source.index, pair.source.value.parameters.pid),
        componentLabel('Variant', item.index, item.value.parameters.variantPid), '', 'Variant',
        unmatchedVideoVariants ? 'UNMATCHED' : 'EXTRA');
    }
    for (const item of variantMatch.unmatchedReference) {
      emitUnpairedEntity(rows, 'video-variant', 'video', getName(sourceJob), sourceJob.index,
        componentLabel('Video Track', pair.reference.index, pair.reference.value.parameters.pid),
        componentLabel('Variant', item.index, item.value.parameters.variantPid), '', 'Variant',
        unmatchedVideoVariants ? 'UNMATCHED' : 'MISSING');
    }
    for (const item of variantMatch.ambiguousSource) {
      emitUnpairedEntity(rows, 'video-variant', 'video', getName(sourceJob), sourceJob.index,
        componentLabel('Video Track', pair.source.index, pair.source.value.parameters.pid),
        componentLabel('Variant', item.index, item.value.parameters.variantPid), '', 'Variant', 'AMBIGUOUS');
    }
    for (const item of variantMatch.ambiguousReference) {
      emitUnpairedEntity(rows, 'video-variant', 'video', getName(sourceJob), sourceJob.index,
        componentLabel('Video Track', pair.reference.index, pair.reference.value.parameters.pid),
        componentLabel('Variant', item.index, item.value.parameters.variantPid), '', 'Variant', 'AMBIGUOUS');
    }
  }

  for (const pair of audioMatch.pairs) {
    audioTrackPairs.set(pair.source.index, pair.reference.index);
    const audioVariants = pair.source.value.variants.map((variant) => makeEntity(variant, pair.source.id));
    const referenceVariants = pair.reference.value.variants.map((variant) => makeEntity(variant, pair.reference.id));
    const variantMatch = matchEntities(
      audioVariants,
      referenceVariants,
      audioVariantIdentities(),
      mappingForManual(
        manualMappings,
        'audio-variant',
        sourceJob.index,
        referenceJob.index,
        pair.source.id,
        pair.reference.id,
      ),
    );
    for (const variantPair of variantMatch.pairs) {
      audioVariantPairs.set(
        `${pair.source.index}:${variantPair.source.index}`,
        `${pair.reference.index}:${variantPair.reference.index}`,
      );
      emitFields(
        rows,
        getName(sourceJob),
        sourceJob.index,
        componentLabel('Audio Track', pair.source.index, pair.source.value.parameters.pid),
        componentLabel('Variant', variantPair.source.index),
        '',
        'audio-variant',
        variantPair.reference.value.parameters,
        variantPair.source.value.parameters,
        categories,
        'current-template',
        getName(referenceJob),
      );
    }
    const unmatchedAudioVariants = variantMatch.unmatchedSource.length > 0 &&
      variantMatch.unmatchedReference.length > 0;
    for (const item of [...variantMatch.unmatchedSource, ...variantMatch.ambiguousSource]) {
      emitUnpairedEntity(rows, 'audio-variant', 'audio', getName(sourceJob), sourceJob.index,
        componentLabel('Audio Track', pair.source.index, pair.source.value.parameters.pid),
        componentLabel('Variant', item.index), '', 'Variant',
        variantMatch.ambiguousSource.includes(item) ? 'AMBIGUOUS' : unmatchedAudioVariants ? 'UNMATCHED' : 'EXTRA');
    }
    for (const item of [...variantMatch.unmatchedReference, ...variantMatch.ambiguousReference]) {
      emitUnpairedEntity(rows, 'audio-variant', 'audio', getName(sourceJob), sourceJob.index,
        componentLabel('Audio Track', pair.reference.index, pair.reference.value.parameters.pid),
        componentLabel('Variant', item.index), '', 'Variant',
        variantMatch.ambiguousReference.includes(item) ? 'AMBIGUOUS' : unmatchedAudioVariants ? 'UNMATCHED' : 'MISSING');
    }
  }

  const emitTrackMatch = <T extends VideoTrackSnapshot | AudioTrackSnapshot>(
    match: EntityMatch<T>,
    type: 'video-track' | 'audio-track',
    category: 'video' | 'audio',
  ) => {
    const unmatchedEntities = match.unmatchedSource.length > 0 && match.unmatchedReference.length > 0;
    for (const item of match.pairs) {
      emitFields(
        rows,
        getName(sourceJob),
        sourceJob.index,
        componentLabel(type === 'video-track' ? 'Video Track' : 'Audio Track', item.source.index, item.source.value.parameters.pid),
        '',
        '',
        type,
        item.reference.value.parameters,
        item.source.value.parameters,
        categories,
        'current-template',
        getName(referenceJob),
      );
    }
    for (const item of match.unmatchedSource) {
      emitUnpairedEntity(rows, type, category, getName(sourceJob), sourceJob.index,
        componentLabel(type === 'video-track' ? 'Video Track' : 'Audio Track', item.index, item.value.parameters.pid),
        '', '', type === 'video-track' ? 'Video Track' : 'Audio Track',
        unmatchedEntities ? 'UNMATCHED' : 'EXTRA');
    }
    for (const item of match.unmatchedReference) {
      emitUnpairedEntity(rows, type, category, getName(sourceJob), sourceJob.index,
        componentLabel(type === 'video-track' ? 'Video Track' : 'Audio Track', item.index, item.value.parameters.pid),
        '', '', type === 'video-track' ? 'Video Track' : 'Audio Track',
        unmatchedEntities ? 'UNMATCHED' : 'MISSING');
    }
    for (const item of [...match.ambiguousSource, ...match.ambiguousReference]) {
      emitUnpairedEntity(rows, type, category, getName(sourceJob), sourceJob.index,
        componentLabel(type === 'video-track' ? 'Video Track' : 'Audio Track', item.index, item.value.parameters.pid),
        '', '', type === 'video-track' ? 'Video Track' : 'Audio Track', 'AMBIGUOUS');
    }
  };

  emitTrackMatch(videoMatch, 'video-track', 'video');
  emitTrackMatch(audioMatch, 'audio-track', 'audio');

  return { videoTrackPairs, videoVariantPairs, audioTrackPairs, audioVariantPairs };
}

function compareMappings(
  rows: AuditRow[],
  job: StandardProfileJob,
  sourceProfile: MuxerProfileSnapshot,
  referenceProfile: MuxerProfileSnapshot,
  referenceJobName: string,
  mappingType: 'video' | 'audio',
  trackPairs: Map<number, number>,
  variantPairs: Map<string, string>,
  categories: AuditCategories,
): void {
  if (!categories.output) return;
  const sourceMappings = mappingType === 'video'
    ? sourceProfile.videoMappings
    : sourceProfile.audioMappings;
  const referenceMappings = mappingType === 'video'
    ? referenceProfile.videoMappings
    : referenceProfile.audioMappings;
  const resolveKey = (
    mapping: typeof sourceMappings[number],
    fromSource: boolean,
  ): string | undefined => {
    if (!isKnown(mapping.trackIndex) || !isKnown(mapping.variantIndex) ||
      typeof mapping.trackIndex.value !== 'number' || typeof mapping.variantIndex.value !== 'number') {
      return undefined;
    }
    if (!fromSource) return `${mapping.trackIndex.value}:${mapping.variantIndex.value}`;
    const track = mappingType === 'video'
      ? trackPairs.get(mapping.trackIndex.value)
      : trackPairs.get(mapping.trackIndex.value);
    const variant = mappingType === 'video'
      ? variantPairs.get(`${mapping.trackIndex.value}:${mapping.variantIndex.value}`)
      : variantPairs.get(`${mapping.trackIndex.value}:${mapping.variantIndex.value}`);
    if (track === undefined || !variant) return undefined;
    return `${track}:${Number(variant.split(':')[1])}`;
  };
  const sourceGroups = new Map<string, number[]>();
  sourceMappings.forEach((mapping, index) => {
    const key = resolveKey(mapping, true);
    if (!key) return;
    const list = sourceGroups.get(key) ?? [];
    list.push(index);
    sourceGroups.set(key, list);
  });
  const referenceGroups = new Map<string, number[]>();
  referenceMappings.forEach((mapping, index) => {
    const key = resolveKey(mapping, false);
    if (!key) return;
    const list = referenceGroups.get(key) ?? [];
    list.push(index);
    referenceGroups.set(key, list);
  });
  const keys = new Set([...sourceGroups.keys(), ...referenceGroups.keys()]);
  for (const key of keys) {
    const sourceIndexes = sourceGroups.get(key) ?? [];
    const referenceIndexes = referenceGroups.get(key) ?? [];
    const count = Math.max(sourceIndexes.length, referenceIndexes.length);
    for (let occurrence = 0; occurrence < count; occurrence += 1) {
      const hasSource = occurrence < sourceIndexes.length;
      const hasReference = occurrence < referenceIndexes.length;
      const status: AuditStatus = hasSource && hasReference
        ? sourceIndexes.length > 1 || referenceIndexes.length > 1 ? 'AMBIGUOUS' : 'PASS'
        : hasSource ? 'EXTRA' : 'MISSING';
      addRow(rows, {
        category: 'output',
        jobName: getName(job),
        referenceJobName,
        jobIndex: job.index,
        track: `${mappingType === 'video' ? 'Video' : 'Audio'} Track Mapping`,
        variant: '',
        profile: profileLabel(sourceProfile),
        parameter: `${mappingType} mapping`,
        expected: hasReference
          ? { status: 'known', value: key, sourcePath: '$' }
          : { status: 'missing' },
        actual: hasSource
          ? { status: 'known', value: key, sourcePath: '$' }
          : { status: 'missing' },
        status,
        entityType: 'track-mapping',
      });
    }
  }
  const resolvedSourceCount = [...sourceGroups.values()].reduce((sum, indexes) => sum + indexes.length, 0);
  const resolvedReferenceCount = [...referenceGroups.values()].reduce((sum, indexes) => sum + indexes.length, 0);
  if (
    sourceMappings.length !== resolvedSourceCount ||
    referenceMappings.length !== resolvedReferenceCount
  ) {
    addRow(rows, {
      category: 'output',
      jobName: getName(job),
      referenceJobName,
      jobIndex: job.index,
      track: `${mappingType === 'video' ? 'Video' : 'Audio'} Track Mapping`,
      variant: '',
      profile: profileLabel(sourceProfile),
      parameter: 'Mapping target resolution',
      expected: { status: 'unknown', reason: 'One or more mapping targets could not be resolved to a unique Track/Variant pair.' },
      actual: { status: 'unknown', reason: 'One or more mapping targets could not be resolved to a unique Track/Variant pair.' },
      status: 'UNKNOWN',
      entityType: 'track-mapping',
    });
  }
}

function pairProfiles(
  rows: AuditRow[],
  sourceJob: StandardProfileJob,
  referenceJob: StandardProfileJob,
  categories: AuditCategories,
  manualMappings: ManualAuditMapping[] | undefined,
  trackPairs: ReturnType<typeof pairTracks>,
): EntityMatch<MuxerProfileSnapshot> {
  const sourceProfiles = sourceJob.profiles.map((profile) => makeEntity(profile, sourceJob.id));
  const referenceProfiles = referenceJob.profiles.map((profile) => makeEntity(profile, referenceJob.id));
  const match = matchEntities(
    sourceProfiles,
    referenceProfiles,
    muxerProfileIdentities(),
    mappingForManual(manualMappings, 'muxer-profile', sourceJob.index, referenceJob.index),
  );
  for (const pair of match.pairs) {
    emitFields(
      rows,
      getName(sourceJob),
      sourceJob.index,
      '',
      '',
      profileLabel(pair.source.value),
      'muxer-profile',
      pair.reference.value.parameters,
      pair.source.value.parameters,
      categories,
      'current-template',
      getName(referenceJob),
    );
    compareMappings(rows, sourceJob, pair.source.value, pair.reference.value, getName(referenceJob), 'video',
      trackPairs.videoTrackPairs, trackPairs.videoVariantPairs, categories);
    compareMappings(rows, sourceJob, pair.source.value, pair.reference.value, getName(referenceJob), 'audio',
      trackPairs.audioTrackPairs, trackPairs.audioVariantPairs, categories);
  }
  const unmatchedProfiles = match.unmatchedSource.length > 0 && match.unmatchedReference.length > 0;
  for (const item of match.unmatchedSource) {
    emitUnpairedEntity(rows, 'muxer-profile', 'output', getName(sourceJob), sourceJob.index,
      '', '', profileLabel(item.value), 'Muxer Profile', unmatchedProfiles ? 'UNMATCHED' : 'EXTRA');
  }
  for (const item of match.unmatchedReference) {
    emitUnpairedEntity(rows, 'muxer-profile', 'output', getName(sourceJob), sourceJob.index,
      '', '', profileLabel(item.value), 'Muxer Profile', unmatchedProfiles ? 'UNMATCHED' : 'MISSING');
  }
  for (const item of [...match.ambiguousSource, ...match.ambiguousReference]) {
    emitUnpairedEntity(rows, 'muxer-profile', 'output', getName(sourceJob), sourceJob.index,
      '', '', profileLabel(item.value), 'Muxer Profile', 'AMBIGUOUS');
  }
  return match;
}

function pairFormatConfigurations(
  rows: AuditRow[],
  sourceJob: StandardProfileJob,
  referenceJob: StandardProfileJob,
  categories: AuditCategories,
  manualMappings: ManualAuditMapping[] | undefined,
): EntityMatch<FormatConfigurationSnapshot> {
  const sourceConfigurations = (sourceJob.formatConfigurations ?? [])
    .map((configuration) => makeEntity(configuration, sourceJob.id));
  const referenceConfigurations = (referenceJob.formatConfigurations ?? [])
    .map((configuration) => makeEntity(configuration, referenceJob.id));
  const match = matchEntities(
    sourceConfigurations,
    referenceConfigurations,
    formatConfigurationIdentities(),
    mappingForManual(manualMappings, 'format-configuration', sourceJob.index, referenceJob.index),
  );
  for (const pair of match.pairs) {
    emitFields(
      rows,
      getName(sourceJob),
      sourceJob.index,
      '',
      '',
      `Format Configuration ${pair.source.index + 1}`,
      'format-configuration',
      pair.reference.value.parameters,
      pair.source.value.parameters,
      categories,
      'current-template',
      getName(referenceJob),
    );
  }
  const unmatchedConfigurations = match.unmatchedSource.length > 0 &&
    match.unmatchedReference.length > 0;
  for (const item of match.unmatchedSource) {
    emitUnpairedEntity(rows, 'format-configuration', 'output', getName(sourceJob), sourceJob.index,
      '', '', `Format Configuration ${item.index + 1}`, 'Format Configuration',
      unmatchedConfigurations ? 'UNMATCHED' : 'EXTRA');
  }
  for (const item of match.unmatchedReference) {
    emitUnpairedEntity(rows, 'format-configuration', 'output', getName(sourceJob), sourceJob.index,
      '', '', `Format Configuration ${item.index + 1}`, 'Format Configuration',
      unmatchedConfigurations ? 'UNMATCHED' : 'MISSING');
  }
  for (const item of [...match.ambiguousSource, ...match.ambiguousReference]) {
    emitUnpairedEntity(rows, 'format-configuration', 'output', getName(sourceJob), sourceJob.index,
      '', '', `Format Configuration ${item.index + 1}`, 'Format Configuration', 'AMBIGUOUS');
  }
  return match;
}

function inspectJob(
  rows: AuditRow[],
  job: StandardProfileJob,
  categories: AuditCategories,
): { profiles: number } {
  const jobName = getName(job);
  let profiles = 0;
  for (const configuration of job.formatConfigurations ?? []) {
    profiles += 1;
    emitFields(
      rows,
      jobName,
      job.index,
      '',
      '',
      `Format Configuration ${configuration.index + 1}`,
      'format-configuration',
      undefined,
      configuration.parameters,
      categories,
      'inspect',
    );
  }
  emitFields(
    rows,
    jobName,
    job.index,
    '',
    '',
    '',
    'job',
    undefined,
    {
      videoTrackCount: {
        status: 'known',
        value: job.videoTracks.length,
        sourcePath: '$',
      },
      audioTrackCount: {
        status: 'known',
        value: job.audioTracks.length,
        sourcePath: '$',
      },
    },
    categories,
    'inspect',
  );
  for (const track of job.videoTracks) {
    const trackLabel = componentLabel('Video Track', track.index, track.parameters.pid);
    emitFields(rows, jobName, job.index, trackLabel, '', '', 'video-track', undefined,
      track.parameters, categories, 'inspect');
    for (const variant of track.variants) {
      profiles += 1;
      emitFields(rows, jobName, job.index, trackLabel,
        componentLabel('Variant', variant.index, variant.parameters.variantPid),
        '', 'video-variant', undefined, variant.parameters, categories, 'inspect');
    }
  }
  for (const track of job.audioTracks) {
    const trackLabel = componentLabel('Audio Track', track.index, track.parameters.pid);
    emitFields(rows, jobName, job.index, trackLabel, '', '', 'audio-track', undefined,
      track.parameters, categories, 'inspect');
    for (const variant of track.variants) {
      profiles += 1;
      emitFields(rows, jobName, job.index, trackLabel,
        componentLabel('Variant', variant.index), '', 'audio-variant', undefined,
        variant.parameters, categories, 'inspect');
    }
  }
  for (const profile of job.profiles) {
    profiles += 1;
    emitFields(rows, jobName, job.index, '', '', profileLabel(profile), 'muxer-profile',
      undefined, profile.parameters, categories, 'inspect');
    for (const mappingType of ['videoMappings', 'audioMappings'] as const) {
      const mappings = profile[mappingType];
      mappings.forEach((mapping, index) => {
        const category = 'output';
        if (!categories[category]) return;
        const [trackName, variantName] = mappingType === 'videoMappings'
          ? ['Video Track Mapping', 'Video Variant']
          : ['Audio Track Mapping', 'Audio Variant'];
        for (const [fieldName, field] of Object.entries({
          TrackIdx: mapping.trackIndex,
          VariantIdx: mapping.variantIndex,
        })) {
          addRow(rows, {
            category,
            jobName,
            jobIndex: job.index,
            track: `${trackName} ${index + 1}`,
            variant: variantName,
            profile: profileLabel(profile),
            parameter: fieldName,
            expected: { status: 'missing' },
            actual: field,
            status: field.status === 'known' ? 'INSPECTED' : field.status === 'unknown' ? 'UNKNOWN' : 'MISSING',
            entityType: 'track-mapping',
          });
        }
      });
    }
  }
  return { profiles };
}

function emptyCoverage(): AuditCoverage {
  return { matched: 0, actual: 0, expected: 0, percentage: 0 };
}

function coverage(matched: number, actual: number, expected: number): AuditCoverage {
  const total = actual + expected;
  return {
    matched,
    actual,
    expected,
    percentage: total === 0 ? 100 : Math.round((matched * 2 / total) * 100),
  };
}

function summarize(rows: AuditRow[]): AuditReport['summary'] {
  const summary = { ...EMPTY_SUMMARY };
  for (const row of rows) summary[row.status] += 1;
  return summary;
}

export function runSmartAudit(inputs: AuditInputs): AuditReport {
  const rows: AuditRow[] = [];
  const referenceJobs = inputs.referenceJobs ?? [];
  let jobCoverage = emptyCoverage();
  let profileCoverage = emptyCoverage();

  if (inputs.mode === 'inspect' || !inputs.referenceJobs) {
    let profileCount = 0;
    for (const job of inputs.actualJobs) {
      const result = inspectJob(rows, job, inputs.categories);
      profileCount += result.profiles;
    }
    jobCoverage = { matched: inputs.actualJobs.length, actual: inputs.actualJobs.length, expected: 0, percentage: 100 };
    profileCoverage = { matched: profileCount, actual: profileCount, expected: 0, percentage: 100 };
  } else {
    const manualJobMappings = (inputs.manualMappings ?? [])
      .filter((mapping) => mapping.entityType === 'job')
      .map((mapping) => ({
        sourceIndex: mapping.sourceJobIndex,
        referenceIndex: mapping.referenceJobIndex,
      }));
    const jobMatches = compareStandardProfileJobs(inputs.actualJobs, referenceJobs, manualJobMappings)
      .jobOverview;
    if (!jobMatches) throw new Error('Multi-Job matching did not return Job coverage details.');
    const sourceByIndex = new Map(inputs.actualJobs.map((job) => [job.index, job]));
    const referenceByIndex = new Map(referenceJobs.map((job) => [job.index, job]));
    let matchedProfiles = 0;
    let totalActualProfiles = 0;
    let totalReferenceProfiles = 0;
    for (const job of inputs.actualJobs) {
      totalActualProfiles += job.videoTracks.reduce((sum, track) => sum + track.variants.length, 0)
        + job.audioTracks.reduce((sum, track) => sum + track.variants.length, 0)
        + job.profiles.length + (job.formatConfigurations?.length ?? 0);
    }
    for (const job of referenceJobs) {
      totalReferenceProfiles += job.videoTracks.reduce((sum, track) => sum + track.variants.length, 0)
        + job.audioTracks.reduce((sum, track) => sum + track.variants.length, 0)
        + job.profiles.length + (job.formatConfigurations?.length ?? 0);
    }

    for (const entry of jobMatches.entries) {
      if (entry.status !== 'paired' || entry.sourceIndex === undefined || entry.referenceIndex === undefined) {
        const source = entry.sourceIndex === undefined ? undefined : sourceByIndex.get(entry.sourceIndex);
        const reference = entry.referenceIndex === undefined ? undefined : referenceByIndex.get(entry.referenceIndex);
        const status = entry.status === 'ambiguous'
          ? 'AMBIGUOUS'
          : entry.status === 'unmatched-source' ? 'EXTRA' : 'MISSING';
        addRow(rows, {
          category: 'other',
          jobName: source ? getName(source) : reference ? getName(reference) : 'Job',
          referenceJobName: reference ? getName(reference) : undefined,
          jobIndex: source?.index ?? reference?.index,
          track: '',
          variant: '',
          profile: '',
          parameter: 'Job pairing',
          expected: reference ? { status: 'known', value: getName(reference), sourcePath: reference.sourcePath } : { status: 'missing' },
          actual: source ? { status: 'known', value: getName(source), sourcePath: source.sourcePath } : { status: 'missing' },
          status,
          entityType: 'job',
        });
        continue;
      }
      const source = sourceByIndex.get(entry.sourceIndex);
      const reference = referenceByIndex.get(entry.referenceIndex);
      if (!source || !reference) continue;
      emitFields(
        rows,
        getName(source),
        source.index,
        '',
        '',
        '',
        'job',
        {
          videoTrackCount: {
            status: 'known',
            value: reference.videoTracks.length,
            sourcePath: reference.sourcePath,
          },
          audioTrackCount: {
            status: 'known',
            value: reference.audioTracks.length,
            sourcePath: reference.sourcePath,
          },
          drmEnabled: reference.drmEnabled,
        },
        {
          videoTrackCount: {
            status: 'known',
            value: source.videoTracks.length,
            sourcePath: source.sourcePath,
          },
          audioTrackCount: {
            status: 'known',
            value: source.audioTracks.length,
            sourcePath: source.sourcePath,
          },
          drmEnabled: source.drmEnabled,
        },
        inputs.categories,
        inputs.mode,
        getName(reference),
      );
      const tracks = pairTracks(rows, source, reference, inputs.categories, inputs.manualMappings);
      const configurations = pairFormatConfigurations(rows, source, reference, inputs.categories, inputs.manualMappings);
      const profiles = pairProfiles(rows, source, reference, inputs.categories, inputs.manualMappings, tracks);
      matchedProfiles += source.videoTracks.reduce((sum, track) =>
        sum + track.variants.filter((variant) =>
          tracks.videoVariantPairs.has(`${track.index}:${variant.index}`)).length, 0)
        + source.audioTracks.reduce((sum, track) =>
          sum + track.variants.filter((variant) =>
            tracks.audioVariantPairs.has(`${track.index}:${variant.index}`)).length, 0)
        + profiles.pairs.length + configurations.pairs.length;
    }
    jobCoverage = coverage(jobMatches.pairedJobs, jobMatches.totalSourceJobs, jobMatches.totalReferenceJobs);
    profileCoverage = coverage(matchedProfiles, totalActualProfiles, totalReferenceProfiles);
    for (const row of rows) {
      if (!inputs.categories[row.category]) row.status = 'NOT APPLICABLE';
    }
  }

  const evaluatedParameters = rows.filter((row) =>
    row.status === 'PASS' || row.status === 'MISMATCH' || row.status === 'INSPECTED');
  const incompleteParameters = rows.filter((row) =>
    row.status === 'MISSING' || row.status === 'UNKNOWN');
  const totalParameters = evaluatedParameters.length + incompleteParameters.length;
  const parameterCoverage = inputs.mode === 'inspect'
    ? {
      matched: evaluatedParameters.length,
      actual: totalParameters,
      expected: 0,
      percentage: totalParameters === 0
        ? 100
        : Math.round(evaluatedParameters.length / totalParameters * 100),
    }
    : coverage(
      evaluatedParameters.length,
      totalParameters,
      totalParameters,
    );

  return {
    mode: inputs.mode,
    reference: inputs.reference,
    rows,
    summary: summarize(rows),
    coverage: {
      jobs: jobCoverage,
      profiles: profileCoverage,
      parameters: parameterCoverage,
    },
  };
}
