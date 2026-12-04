import { compareJsonWithPathBases, summarizeComparisonRows } from './diff-engine';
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
  codecs: Set<'H264' | 'H265'>;
};

type Pair = {
  source: TitanJobDescriptor;
  reference: TitanJobDescriptor;
  method: 'Job Name' | 'Template Name' | 'Manual';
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

function describeJob(value: JsonValue, index: number, path: string): TitanJobDescriptor {
  const root = isJsonObject(value) ? value : {};
  const device = isJsonObject(root.Device) ? root.Device : {};
  const template = isJsonObject(device.Template) ? device.Template : {};
  const name = getString(root.Name);
  const templateName = getString(template.Name);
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
    codecs: findCodecs(name, templateName),
  };
}

export function extractTitanJobs(value: JsonValue): TitanJobDescriptor[] {
  if (Array.isArray(value)) {
    return value.map((job, index) => describeJob(job, index, appendArrayPath('$', index)));
  }
  return [describeJob(value, 0, '$')];
}

function codecLabel(codecs: Set<'H264' | 'H265'>): string {
  if (codecs.size > 1) return 'Mixed';
  if (codecs.has('H264')) return 'AVC/H264';
  if (codecs.has('H265')) return 'HEVC/H265';
  return 'Unknown';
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
        if (sourceIndexes.length === 1 && referenceIndexes?.length === 1) {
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

  const ambiguousSource = new Set<number>();
  const ambiguousReference = new Set<number>();
  for (const sourceIndex of remainingSource) {
    const source = sourceByIndex.get(sourceIndex);
    if (source && sharesIdentityWithKeys(source, referenceIdentityKeys)) ambiguousSource.add(sourceIndex);
  }
  for (const referenceIndex of remainingReference) {
    const reference = referenceByIndex.get(referenceIndex);
    if (reference && sharesIdentityWithKeys(reference, sourceIdentityKeys)) ambiguousReference.add(referenceIndex);
  }
  return { pairs, ambiguousSource, ambiguousReference };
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

function mergeCodecs(source: TitanJobDescriptor, reference: TitanJobDescriptor): Set<'H264' | 'H265'> {
  return new Set([...source.codecs, ...reference.codecs]);
}

function pairEntry(pair: Pair, result: ComparisonResult): JobComparisonEntry {
  return {
    id: `source-${pair.source.index}-reference-${pair.reference.index}`,
    status: 'paired',
    sourceIndex: pair.source.index,
    referenceIndex: pair.reference.index,
    sourceName: pair.source.name,
    referenceName: pair.reference.name,
    codec: codecLabel(mergeCodecs(pair.source, pair.reference)),
    matchMethod: pair.method,
    summary: result.summary,
  };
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
  let ignoredValueCount = 0;
  const entries: JobComparisonEntry[] = [];
  for (const pair of pairs) {
    const jobId = `source-${pair.source.index}-reference-${pair.reference.index}`;
    const jobIdentifier = `${pair.source.name} ↔ ${pair.reference.name}`;
    const result = compareJsonWithPathBases(
      pair.source.value,
      pair.reference.value,
      ignoredPaths,
      pair.source.path,
      pair.reference.path,
      {
        jobId,
        jobIdentifier,
        sourceJob: pair.source.name,
        referenceJob: pair.reference.name,
        codec: codecLabel(mergeCodecs(pair.source, pair.reference)),
      },
    );
    rows.push(...result.rows);
    ignoredValueCount += result.ignoredValueCount;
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
      codec: codecLabel(sourceJob.codecs),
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
      codec: codecLabel(referenceJob.codecs),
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

  return {
    rows,
    summary: summarizeComparisonRows(rows),
    ignoredValueCount,
    jobOverview,
  };
}
