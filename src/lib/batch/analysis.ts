import type { TemplateCatalogEntry } from '../template-catalog';
import type { BatchIssue, BatchOutputEndpoint, BatchRowState } from './types';

export interface OutputInspection {
  jobCount: number;
  jobNames: string[];
  codecs: string[];
  endpoints: BatchOutputEndpoint[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Same detection rule as scripts/template-catalog.mjs so output codecs are comparable with the catalog.
function collectCodecs(document: unknown): string[] {
  const codecs = new Set<string>();
  const pending: unknown[] = [document];
  while (pending.length > 0) {
    const value = pending.pop();
    if (typeof value === 'string') {
      const upper = value.toUpperCase();
      if (/(^|[^A-Z0-9])(?:H[._ -]?264|AVC)(?=$|[^A-Z0-9])/.test(upper)) codecs.add('H264');
      if (/(^|[^A-Z0-9])(?:H[._ -]?265|HEVC)(?=$|[^A-Z0-9])/.test(upper)) codecs.add('H265');
    } else if (Array.isArray(value)) {
      pending.push(...value);
    } else if (isRecord(value)) {
      pending.push(...Object.values(value));
    }
  }
  return ['H264', 'H265'].filter((codec) => codecs.has(codec));
}

function collectEndpoints(outputs: unknown, endpoints: Map<string, BatchOutputEndpoint>): void {
  const pending: unknown[] = [outputs];
  while (pending.length > 0) {
    const value = pending.pop();
    if (Array.isArray(value)) {
      pending.push(...value);
    } else if (isRecord(value)) {
      if (typeof value.Url === 'string' && value.Url.startsWith('udp://')) {
        const networkInterface = typeof value.Interface === 'string' ? value.Interface : undefined;
        endpoints.set(`${value.Url}|${networkInterface ?? ''}`, {
          url: value.Url,
          ...(networkInterface ? { interface: networkInterface } : {}),
        });
      }
      pending.push(...Object.values(value));
    }
  }
}

export class OutputIntegrityError extends Error {
  constructor(
    readonly code: 'OUTPUT_INVALID' | 'JOB_COUNT_MISMATCH' | 'CODEC_MISSING',
    message: string,
  ) {
    super(message);
    this.name = 'OutputIntegrityError';
  }
}

/**
 * Parses the generated JSON and confirms every Job and codec of the source template is
 * still present. Throws OutputIntegrityError when output looks incomplete.
 */
export function inspectGeneratedOutput(content: string, entry: TemplateCatalogEntry): OutputInspection {
  let document: unknown;
  try {
    document = JSON.parse(content);
  } catch {
    throw new OutputIntegrityError('OUTPUT_INVALID', 'Generated output is not valid JSON.');
  }
  if (!Array.isArray(document)) {
    throw new OutputIntegrityError('OUTPUT_INVALID', 'Generated output is not a Job array.');
  }
  if (document.length !== entry.jobCount) {
    throw new OutputIntegrityError(
      'JOB_COUNT_MISMATCH',
      `Generated output has ${document.length} Job(s) but the template has ${entry.jobCount}.`,
    );
  }

  const codecs = collectCodecs(document);
  const missing = entry.detectedCodecs.filter((codec) => !codecs.includes(codec));
  if (missing.length > 0) {
    throw new OutputIntegrityError('CODEC_MISSING', `Generated output is missing codec(s): ${missing.join(', ')}.`);
  }

  const endpoints = new Map<string, BatchOutputEndpoint>();
  const jobNames: string[] = [];
  for (const job of document) {
    if (!isRecord(job)) continue;
    if (typeof job.Name === 'string') jobNames.push(job.Name);
    collectEndpoints(job.Outputs, endpoints);
  }

  return { jobCount: document.length, jobNames, codecs, endpoints: [...endpoints.values()] };
}

/**
 * Adds warnings for rows whose generated outputs use the same address on the same site.
 * Different sites never overlap; a different interface (VLAN) is treated as another network
 * domain. Overlaps are warnings because identical multicast values can be legitimate.
 * Existing overlap warnings are replaced, so the function is idempotent.
 */
export function applyOutputOverlapWarnings(rows: BatchRowState[]): BatchRowState[] {
  const pairs = new Map<string, { a: number; b: number; count: number; sample: string[] }>();
  const bySiteAndUrl = new Map<string, Array<{ rowIndex: number; interface?: string }>>();

  rows.forEach((row, rowIndex) => {
    if (row.status !== 'success' || !row.result) return;
    for (const endpoint of row.result.endpoints) {
      const key = `${row.input.site}|${endpoint.url}`;
      bySiteAndUrl.set(key, [...(bySiteAndUrl.get(key) ?? []), { rowIndex, interface: endpoint.interface }]);
    }
  });

  for (const [key, holders] of bySiteAndUrl) {
    for (let i = 0; i < holders.length; i += 1) {
      for (let j = i + 1; j < holders.length; j += 1) {
        const left = holders[i];
        const right = holders[j];
        if (left.rowIndex === right.rowIndex) continue;
        if (left.interface && right.interface && left.interface !== right.interface) continue;
        const pairKey = `${left.rowIndex}|${right.rowIndex}`;
        const pair = pairs.get(pairKey) ?? { a: left.rowIndex, b: right.rowIndex, count: 0, sample: [] };
        pair.count += 1;
        if (pair.sample.length < 3) pair.sample.push(key.slice(key.indexOf('|') + 1));
        pairs.set(pairKey, pair);
      }
    }
  }

  const added = new Map<number, BatchIssue[]>();
  for (const pair of pairs.values()) {
    const describe = (other: number): BatchIssue => ({
      severity: 'warning',
      code: 'OUTPUT_ENDPOINT_OVERLAP',
      message: `${pair.count} output address(es) are also generated by row ${rows[other].rowId} on the same site and interface (for example ${pair.sample.join(', ')}). Confirm they belong to different network domains.`,
      relatedRowIds: [rows[other].rowId],
    });
    added.set(pair.a, [...(added.get(pair.a) ?? []), describe(pair.b)]);
    added.set(pair.b, [...(added.get(pair.b) ?? []), describe(pair.a)]);
  }

  return rows.map((row, index) => ({
    ...row,
    issues: [
      ...row.issues.filter((issue) => issue.code !== 'OUTPUT_ENDPOINT_OVERLAP'),
      ...(added.get(index) ?? []),
    ],
  }));
}
