import { applyIgnoreRules, compareJsonWithPathBases, summarizeComparisonRows } from './diff-engine';
import { appendArrayPath, isJsonObject } from './json-utils';
import type {
  ComparisonResult,
  ComparisonSummary,
  JobComparisonEntry,
  JobComparisonOverview,
  JsonValue,
  ManualJobMapping,
} from './types';

export type TitanJobDescriptor = {
  index: number;
  value: JsonValue;
  path: string;
  name: string;
  templateName: string;
  exactNameKey: string;
  exactTemplateNameKey: string;
  nameKey: string;
  templateNameKey: string;
  nameCodecs: Set<'H264' | 'H265'>;
  verifiedCodecs: Set<string>;
  codecLabels: string[];
  structure: number[];
  structureLabels: string[];
  profileCount: number;
};

type Pair = {
  source: TitanJobDescriptor;
  reference: TitanJobDescriptor;
  method:
    | 'Job Name'
    | 'Template Name'
    | 'Verified Codec + Structure'
    | 'Track/Muxer Structure'
    | 'Manual';
};

type IdentityTier = {
  id: string;
  method: 'Job Name' | 'Template Name';
  getKey: (job: TitanJobDescriptor) => string;
};

const IDENTITY_TIERS: IdentityTier[] = [
  { id: 'exact-name', method: 'Job Name', getKey: (job) => job.exactNameKey },
  { id: 'exact-template', method: 'Template Name', getKey: (job) => job.exactTemplateNameKey },
  { id: 'normalized-name', method: 'Job Name', getKey: (job) => job.nameKey },
  { id: 'normalized-template', method: 'Template Name', getKey: (job) => job.templateNameKey },
];

const EMPTY_SUMMARY: ComparisonSummary = {
  totalCompared: 0,
  Matched: 0,
  Modified: 0,
  Added: 0,
  Removed: 0,
  'Type Changed': 0,
};

function getString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function normalizeIdentity(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/(^|[^a-z0-9])(?:H\s*\.?\s*264|AVC)(?=$|[^a-z0-9])/gi, '$1 codec ')
    .replace(/(^|[^a-z0-9])(?:H\s*\.?\s*265|HEVC)(?=$|[^a-z0-9])/gi, '$1 codec ')
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function normalizeExactIdentity(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/(^|[^a-z0-9])(?:H\s*\.?\s*264|AVC)(?=$|[^a-z0-9])/gi, '$1 h264 ')
    .replace(/(^|[^a-z0-9])(?:H\s*\.?\s*265|HEVC)(?=$|[^a-z0-9])/gi, '$1 h265 ')
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function findCodecs(...values: string[]): Set<'H264' | 'H265'> {
  const joined = values.join(' ');
  const codecs = new Set<'H264' | 'H265'>();
  if (/(^|[^a-z0-9])(?:H\s*\.?\s*264|AVC)(?=$|[^a-z0-9])/i.test(joined)) codecs.add('H264');
  if (/(^|[^a-z0-9])(?:H\s*\.?\s*265|HEVC)(?=$|[^a-z0-9])/i.test(joined)) codecs.add('H265');
  return codecs;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function normalizeVerifiedCodec(value: string): string {
  const normalized = value.normalize('NFKC').toLocaleLowerCase().replace(/[^a-z0-9]+/g, '');
  if (normalized === 'avc' || normalized === 'h264') return 'h264';
  if (normalized === 'hevc' || normalized === 'h265') return 'h265';
  return normalized;
}

function getTechnicalJobInfo(value: JsonValue): {
  codecs: Set<string>;
  codecLabels: string[];
  structure: number[];
  structureLabels: string[];
  profileCount: number;
} {
  const template = asRecord(asRecord(asRecord(value).Device).Template);
  const tracks = asRecord(template.Tracks);
  const videoTracks = asArray(tracks.VideoTracks).map(asRecord);
  const audioTracks = asArray(tracks.AudioTracks).map(asRecord);
  const videoVariants = videoTracks.map((track) => asArray(track.Variants).map(asRecord));
  const audioVariants = audioTracks.map((track) => asArray(track.Variants));
  const formats = asArray(template.FormatConfigurations).map(asRecord);
  const profiles = formats.flatMap((format) => {
    const muxer = asRecord(format.TSMuxer);
    return asArray(muxer.Profiles).map((profile) => asRecord(profile));
  });
  const codecs = new Set<string>();
  const codecLabels = new Set<string>();

  for (const variants of videoVariants) {
    for (const variant of variants) {
      const codec = asRecord(variant.Encoding).Codec;
      if (typeof codec !== 'string' || codec.trim() === '') continue;
      codecs.add(normalizeVerifiedCodec(codec));
      codecLabels.add(codec.trim());
    }
  }

  const formatTypes = formats
    .map((format) => format.Type)
    .filter((type): type is string => typeof type === 'string')
    .map((type) => type.normalize('NFKC').toLocaleLowerCase())
    .sort();
  const structure = [
    videoTracks.length,
    audioTracks.length,
    videoVariants.reduce((count, variants) => count + variants.length, 0),
    audioVariants.reduce((count, variants) => count + variants.length, 0),
    formats.length,
    profiles.length,
    profiles.reduce((count, profile) => count + asArray(asRecord(profile.TracksMapping).VideoTrackList).length, 0),
    profiles.reduce((count, profile) => count + asArray(asRecord(profile.TracksMapping).AudioTrackList).length, 0),
  ];
  const structureLabels = [
    ...videoVariants.map((variants) => `video-variants:${variants.length}`).sort(),
    ...audioVariants.map((variants) => `audio-variants:${variants.length}`).sort(),
    ...formatTypes.map((type) => `format:${type}`),
  ].sort();

  return {
    codecs,
    codecLabels: [...codecLabels].sort((a, b) => a.localeCompare(b)),
    structure,
    structureLabels,
    profileCount:
      videoVariants.reduce((count, variants) => count + variants.length, 0) +
      audioVariants.reduce((count, variants) => count + variants.length, 0),
  };
}

function describeJob(value: JsonValue, index: number, path: string): TitanJobDescriptor {
  const root = isJsonObject(value) ? value : {};
  const device = isJsonObject(root.Device) ? root.Device : {};
  const template = isJsonObject(device.Template) ? device.Template : {};
  const name = getString(root.Name);
  const templateName = getString(template.Name);
  const technical = getTechnicalJobInfo(value);
  return {
    index,
    value,
    path,
    name: name || templateName || `Job ${index + 1}`,
    templateName,
    exactNameKey: normalizeExactIdentity(name),
    exactTemplateNameKey: normalizeExactIdentity(templateName),
    nameKey: normalizeIdentity(name),
    templateNameKey: normalizeIdentity(templateName),
    nameCodecs: findCodecs(name, templateName),
    verifiedCodecs: technical.codecs,
    codecLabels: technical.codecLabels,
    structure: technical.structure,
    structureLabels: technical.structureLabels,
    profileCount: technical.profileCount,
  };
}

export function extractTitanJobs(value: JsonValue): TitanJobDescriptor[] {
  if (Array.isArray(value)) {
    return value.map((job, index) => describeJob(job, index, appendArrayPath('$', index)));
  }
  return [describeJob(value, 0, '$')];
}

function codecLabel(job: TitanJobDescriptor): string {
  if (job.verifiedCodecs.size > 0) {
    const labels = new Set<string>();
    for (const codec of job.verifiedCodecs) {
      if (codec === 'h264') labels.add('AVC/H264');
      else if (codec === 'h265') labels.add('HEVC/H265');
      else {
        const label = job.codecLabels.find((candidate) => normalizeVerifiedCodec(candidate) === codec);
        labels.add(label ?? codec);
      }
    }
    return [...labels].sort((a, b) => a.localeCompare(b)).join(', ');
  }
  const labels = [...job.nameCodecs].map((codec) => codec === 'H264' ? 'AVC/H264' : 'HEVC/H265');
  return labels.length > 0 ? labels.join(', ') : 'Unknown';
}

function codecsAreCompatible(source: TitanJobDescriptor, reference: TitanJobDescriptor): boolean {
  if (source.verifiedCodecs.size > 0 && reference.verifiedCodecs.size > 0) {
    return [...source.verifiedCodecs].some((codec) => reference.verifiedCodecs.has(codec));
  }
  if (source.nameCodecs.size > 0 && reference.nameCodecs.size > 0) {
    return [...source.nameCodecs].some((codec) => reference.nameCodecs.has(codec));
  }
  return true;
}

function structureScore(source: TitanJobDescriptor, reference: TitanJobDescriptor): number {
  let score = source.structure.reduce(
    (total, value, index) => total + (value === reference.structure[index] ? 1 : 0),
    0,
  );
  const sourceDistribution = source.structureLabels.join(',');
  const referenceDistribution = reference.structureLabels.join(',');
  if (sourceDistribution === referenceDistribution) score += 2;
  return score;
}

function candidateScore(source: TitanJobDescriptor, reference: TitanJobDescriptor): number | null {
  if (!codecsAreCompatible(source, reference)) return null;
  const structure = structureScore(source, reference);
  const sharedVerifiedCodec = [...source.verifiedCodecs].some((codec) =>
    reference.verifiedCodecs.has(codec),
  );
  const sharedNameCodec = [...source.nameCodecs].some((codec) =>
    reference.nameCodecs.has(codec),
  );
  const hasVariantOrMuxerStructure = (job: TitanJobDescriptor) =>
    [...job.structure.slice(2, 4), ...job.structure.slice(5)].some((value) => value > 0) ||
    job.structureLabels.some((label) => label.startsWith('format:'));
  if (structure < 3) return null;
  if (
    !sharedVerifiedCodec &&
    !sharedNameCodec &&
    (!hasVariantOrMuxerStructure(source) ||
      !hasVariantOrMuxerStructure(reference) ||
      structure < 6)
  ) return null;
  return structure + (sharedVerifiedCodec ? 100 : sharedNameCodec ? 50 : 0);
}

function getStructureKey(job: TitanJobDescriptor): string {
  return `${job.structure.join(',')}|${job.structureLabels.join(',')}`;
}

function getFallbackKey(job: TitanJobDescriptor): string {
  if (job.verifiedCodecs.size > 0) {
    return `verified:${[...job.verifiedCodecs].sort().join('|')}`;
  }
  if (job.nameCodecs.size > 0) {
    return `name:${[...job.nameCodecs].sort().join('|')}`;
  }
  return `structure:${getStructureKey(job)}`;
}

function matchAutomatically(
  sourceJobs: TitanJobDescriptor[],
  referenceJobs: TitanJobDescriptor[],
): { pairs: Pair[]; ambiguousSource: Set<number>; ambiguousReference: Set<number> } {
  const remainingSource = new Set(sourceJobs.map((job) => job.index));
  const remainingReference = new Set(referenceJobs.map((job) => job.index));
  const sourceByIndex = new Map(sourceJobs.map((job) => [job.index, job]));
  const referenceByIndex = new Map(referenceJobs.map((job) => [job.index, job]));
  const pairs: Pair[] = [];

  while (true) {
    let matchedAtTier = false;
    for (const tier of IDENTITY_TIERS) {
      const sourceGroups = groupRemainingJobs(sourceJobs, remainingSource, tier);
      const referenceGroups = groupRemainingJobs(referenceJobs, remainingReference, tier);
      const uniquePairs: Array<{ sourceIndex: number; referenceIndex: number }> = [];
      for (const [key, sourceIndexes] of sourceGroups) {
        const referenceIndexes = referenceGroups.get(key);
        if (
          sourceIndexes.length === 1 &&
          referenceIndexes?.length === 1 &&
          (tier.id.startsWith('exact-') ||
            codecsAreCompatible(
              sourceByIndex.get(sourceIndexes[0])!,
              referenceByIndex.get(referenceIndexes[0])!,
            ))
        ) {
          uniquePairs.push({
            sourceIndex: sourceIndexes[0],
            referenceIndex: referenceIndexes[0],
          });
        }
      }
      if (uniquePairs.length === 0) continue;

      for (const pair of uniquePairs) {
        const source = sourceByIndex.get(pair.sourceIndex);
        const reference = referenceByIndex.get(pair.referenceIndex);
        if (!source || !reference) continue;
        pairs.push({ source, reference, method: tier.method });
        remainingSource.delete(pair.sourceIndex);
        remainingReference.delete(pair.referenceIndex);
      }
      matchedAtTier = true;
      break;
    }
    if (!matchedAtTier) break;
  }

  const sourceFallbackGroups = groupByFallbackKey(sourceJobs, remainingSource);
  const referenceFallbackGroups = groupByFallbackKey(referenceJobs, remainingReference);
  const ambiguousSource = new Set<number>();
  const ambiguousReference = new Set<number>();
  for (const [key, sourceIndexes] of sourceFallbackGroups) {
    const referenceIndexes = referenceFallbackGroups.get(key);
    if (!referenceIndexes?.length) continue;

    const sourceStructures = groupByStructure(sourceIndexes, sourceByIndex);
    const referenceStructures = groupByStructure(referenceIndexes, referenceByIndex);
    for (const [structure, structureSourceIndexes] of sourceStructures) {
      const structureReferenceIndexes = referenceStructures.get(structure);
      if (
        structureSourceIndexes.length !== 1 ||
        structureReferenceIndexes?.length !== 1
      ) {
        continue;
      }
      const source = sourceByIndex.get(structureSourceIndexes[0]);
      const reference = referenceByIndex.get(structureReferenceIndexes[0]);
      if (!source || !reference || candidateScore(source, reference) === null) continue;
      const method = [...source.verifiedCodecs].some((codec) => reference.verifiedCodecs.has(codec))
        ? 'Verified Codec + Structure'
        : 'Track/Muxer Structure';
      pairs.push({ source, reference, method });
      remainingSource.delete(source.index);
      remainingReference.delete(reference.index);
    }

    const remainingInGroupSource = sourceIndexes.filter((index) => remainingSource.has(index));
    const remainingInGroupReference = referenceIndexes.filter((index) => remainingReference.has(index));
    if (remainingInGroupSource.length > 0 && remainingInGroupReference.length > 0) {
      remainingInGroupSource.forEach((index) => ambiguousSource.add(index));
      remainingInGroupReference.forEach((index) => ambiguousReference.add(index));
    }
  }

  const referenceIdentityKeys = new Set<string>();
  const sourceIdentityKeys = new Set<string>();
  for (const referenceIndex of remainingReference) {
    const reference = referenceByIndex.get(referenceIndex);
    if (reference) addIdentityKeys(referenceIdentityKeys, reference);
  }
  for (const sourceIndex of remainingSource) {
    const source = sourceByIndex.get(sourceIndex);
    if (source) addIdentityKeys(sourceIdentityKeys, source);
  }

  for (const sourceIndex of remainingSource) {
    const source = sourceByIndex.get(sourceIndex);
    if (
      source &&
      referenceJobs.some((reference) => remainingReference.has(reference.index) &&
        codecsAreCompatible(source, reference)) &&
      sharesIdentityWithKeys(source, referenceIdentityKeys)
    ) {
      ambiguousSource.add(sourceIndex);
    }
  }
  for (const referenceIndex of remainingReference) {
    const reference = referenceByIndex.get(referenceIndex);
    if (
      reference &&
      sourceJobs.some((source) => remainingSource.has(source.index) &&
        codecsAreCompatible(source, reference)) &&
      sharesIdentityWithKeys(reference, sourceIdentityKeys)
    ) {
      ambiguousReference.add(referenceIndex);
    }
  }
  return { pairs, ambiguousSource, ambiguousReference };
}

function groupByFallbackKey(
  jobs: TitanJobDescriptor[],
  remaining: Set<number>,
): Map<string, number[]> {
  const groups = new Map<string, number[]>();
  for (const job of jobs) {
    if (!remaining.has(job.index)) continue;
    const key = getFallbackKey(job);
    const group = groups.get(key);
    if (group) group.push(job.index);
    else groups.set(key, [job.index]);
  }
  return groups;
}

function groupByStructure(
  indexes: number[],
  jobs: Map<number, TitanJobDescriptor>,
): Map<string, number[]> {
  const groups = new Map<string, number[]>();
  for (const index of indexes) {
    const job = jobs.get(index);
    if (!job) continue;
    const key = getStructureKey(job);
    const group = groups.get(key);
    if (group) group.push(index);
    else groups.set(key, [index]);
  }
  return groups;
}

function groupRemainingJobs(
  jobs: TitanJobDescriptor[],
  remaining: Set<number>,
  tier: IdentityTier,
): Map<string, number[]> {
  const groups = new Map<string, number[]>();
  for (const job of jobs) {
    if (!remaining.has(job.index)) continue;
    const key = tier.getKey(job);
    if (!key) continue;
    const group = groups.get(key);
    if (group) group.push(job.index);
    else groups.set(key, [job.index]);
  }
  return groups;
}

function addIdentityKeys(keys: Set<string>, job: TitanJobDescriptor): void {
  for (const tier of IDENTITY_TIERS) {
    const key = tier.getKey(job);
    if (key) keys.add(`${tier.id}:${key}`);
  }
}

function sharesIdentityWithKeys(job: TitanJobDescriptor, keys: Set<string>): boolean {
  return IDENTITY_TIERS.some((tier) => {
    const key = tier.getKey(job);
    return Boolean(key && keys.has(`${tier.id}:${key}`));
  });
}

function pairEntry(pair: Pair, result: ComparisonResult): JobComparisonEntry {
  const pairCodec = [...new Set([codecLabel(pair.source), codecLabel(pair.reference)]
    .filter((codec) => codec !== 'Unknown'))].join(', ') || 'Unknown';
  return {
    id: `source-${pair.source.index}-reference-${pair.reference.index}`,
    status: 'paired',
    sourceIndex: pair.source.index,
    referenceIndex: pair.reference.index,
    sourceName: pair.source.name,
    referenceName: pair.reference.name,
    sourceCodec: codecLabel(pair.source),
    referenceCodec: codecLabel(pair.reference),
    sourceProfileCount: pair.source.profileCount,
    referenceProfileCount: pair.reference.profileCount,
    matchReason: `Matched using ${pair.method}; bitrate and GOP values are not used as identity.`,
    codec: pairCodec,
    matchMethod: pair.method,
    summary: result.summary,
  };
}

function getUnmatchedReason(job: TitanJobDescriptor, oppositeJobs: TitanJobDescriptor[], side: string): string {
  if (oppositeJobs.length === 0) return `There are no ${side} Jobs to compare with this Job.`;
  const allHaveConflictingVerifiedCodecs = job.verifiedCodecs.size > 0 &&
    oppositeJobs.every((candidate) =>
      candidate.verifiedCodecs.size > 0 &&
      ![...job.verifiedCodecs].some((codec) => candidate.verifiedCodecs.has(codec)),
    );
  if (allHaveConflictingVerifiedCodecs) {
    return `No ${side} Job has a compatible verified video codec.`;
  }
  return `No unique ${side} Job matched the identity and technical track/muxer structure.`;
}

export function compareTitanJobs(
  source: JsonValue,
  reference: JsonValue,
  ignoredPaths: string[] = [],
  manualMappings: ManualJobMapping[] = [],
): ComparisonResult {
  const sourceJobs = extractTitanJobs(source);
  const referenceJobs = extractTitanJobs(reference);
  const sourceByIndex = new Map(sourceJobs.map((job) => [job.index, job]));
  const referenceByIndex = new Map(referenceJobs.map((job) => [job.index, job]));
  const usedSource = new Set<number>();
  const usedReference = new Set<number>();
  const pairs: Pair[] = [];

  for (const mapping of manualMappings) {
    const sourceJob = sourceByIndex.get(mapping.sourceIndex);
    const referenceJob = referenceByIndex.get(mapping.referenceIndex);
    if (!sourceJob || !referenceJob) throw new Error('Manual mapping references a missing Job.');
    if (usedSource.has(mapping.sourceIndex) || usedReference.has(mapping.referenceIndex)) {
      throw new Error('A Job can only appear in one manual mapping.');
    }
    usedSource.add(mapping.sourceIndex);
    usedReference.add(mapping.referenceIndex);
    pairs.push({ source: sourceJob, reference: referenceJob, method: 'Manual' });
  }

  const auto = matchAutomatically(
    sourceJobs.filter((job) => !usedSource.has(job.index)),
    referenceJobs.filter((job) => !usedReference.has(job.index)),
  );
  pairs.push(...auto.pairs);
  for (const pair of auto.pairs) {
    usedSource.add(pair.source.index);
    usedReference.add(pair.reference.index);
  }

  const rows = [];
  const entries: JobComparisonEntry[] = [];
  for (const pair of pairs) {
    const jobId = `source-${pair.source.index}-reference-${pair.reference.index}`;
    const jobIdentifier = `${pair.source.name} ↔ ${pair.reference.name}`;
    const result = compareJsonWithPathBases(
      pair.source.value,
      pair.reference.value,
      [],
      pair.source.path,
      pair.reference.path,
      {
        jobId,
        jobIdentifier,
        sourceJob: pair.source.name,
        referenceJob: pair.reference.name,
        codec: [...new Set([codecLabel(pair.source), codecLabel(pair.reference)])].join(', '),
      },
    );
    rows.push(...result.rows);
    entries.push(pairEntry(pair, result));
  }

  for (const sourceJob of sourceJobs) {
    if (usedSource.has(sourceJob.index)) continue;
    const isAmbiguous = auto.ambiguousSource.has(sourceJob.index);
    entries.push({
      id: `source-${sourceJob.index}-unpaired`,
      status: isAmbiguous ? 'ambiguous' : 'unmatched-source',
      sourceIndex: sourceJob.index,
      sourceName: sourceJob.name,
      sourceCodec: codecLabel(sourceJob),
      sourceProfileCount: sourceJob.profileCount,
      matchReason: isAmbiguous
        ? 'Multiple compatible Reference Jobs share the best available codec and track/muxer structure.'
        : getUnmatchedReason(sourceJob, referenceJobs, 'Reference'),
      codec: codecLabel(sourceJob),
      matchMethod: isAmbiguous ? 'Ambiguous' : 'Unmatched',
      summary: { ...EMPTY_SUMMARY },
    });
  }
  for (const referenceJob of referenceJobs) {
    if (usedReference.has(referenceJob.index)) continue;
    const isAmbiguous = auto.ambiguousReference.has(referenceJob.index);
    entries.push({
      id: `reference-${referenceJob.index}-unpaired`,
      status: isAmbiguous ? 'ambiguous' : 'unmatched-reference',
      referenceIndex: referenceJob.index,
      referenceName: referenceJob.name,
      referenceCodec: codecLabel(referenceJob),
      referenceProfileCount: referenceJob.profileCount,
      matchReason: isAmbiguous
        ? 'Multiple compatible Source Jobs share the best available codec and track/muxer structure.'
        : getUnmatchedReason(referenceJob, sourceJobs, 'Source'),
      codec: codecLabel(referenceJob),
      matchMethod: isAmbiguous ? 'Ambiguous' : 'Unmatched',
      summary: { ...EMPTY_SUMMARY },
    });
  }

  const totalSourceJobs = sourceJobs.length;
  const totalReferenceJobs = referenceJobs.length;
  const pairedJobs = pairs.length;
  const ambiguousJobs = auto.ambiguousSource.size + auto.ambiguousReference.size;
  const totalJobs = totalSourceJobs + totalReferenceJobs;
  const jobOverview: JobComparisonOverview = {
    totalSourceJobs,
    totalReferenceJobs,
    pairedJobs,
    unmatchedSourceJobs: entries.filter((entry) => entry.status === 'unmatched-source').length,
    unmatchedReferenceJobs: entries.filter((entry) => entry.status === 'unmatched-reference').length,
    ambiguousJobs,
    comparisonCoverage: totalJobs === 0 ? 0 : Math.round((pairedJobs * 2 / totalJobs) * 100),
    entries,
  };

  return applyIgnoreRules({
    rows,
    ignoredRows: [],
    summary: summarizeComparisonRows(rows),
    ignoredValueCount: 0,
    jobOverview,
  }, ignoredPaths);
}
