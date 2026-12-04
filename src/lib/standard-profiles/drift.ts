import type { TemplateCatalogEntry } from '../template-catalog';
import type { StandardProfileSet } from './types';

export type TemplateDriftStatus =
  | 'current'
  | 'source-updated'
  | 'source-renamed'
  | 'source-missing'
  | 'source-ambiguous'
  | 'source-unavailable';

export type TemplateDrift = {
  status: TemplateDriftStatus;
  entry?: TemplateCatalogEntry;
};

export function detectTemplateDrift(
  profile: StandardProfileSet,
  entries: TemplateCatalogEntry[],
): TemplateDrift {
  const source = profile.templateSource;
  const filenameMatch = entries.find((entry) => entry.filename === source.filename);
  if (filenameMatch) {
    if (filenameMatch.validationStatus !== 'valid') {
      return { status: 'source-unavailable', entry: filenameMatch };
    }
    if (
      filenameMatch.contentHash === source.contentHash &&
      filenameMatch.templateRevision === source.templateRevision
    ) {
      return { status: 'current', entry: filenameMatch };
    }
    return { status: 'source-updated', entry: filenameMatch };
  }

  const hashMatches = entries.filter(
    (entry) => entry.validationStatus === 'valid' && entry.contentHash === source.contentHash,
  );
  if (hashMatches.length > 1) return { status: 'source-ambiguous' };
  if (hashMatches.length === 1) {
    const [renamed] = hashMatches;
    return renamed.templateRevision === source.templateRevision
      ? { status: 'source-renamed', entry: renamed }
      : { status: 'source-updated', entry: renamed };
  }
  return { status: 'source-missing' };
}

export function getDriftLabel(status: TemplateDriftStatus): string {
  const labels: Record<TemplateDriftStatus, string> = {
    current: 'Current',
    'source-updated': 'Source Updated',
    'source-renamed': 'Source Renamed',
    'source-missing': 'Source Missing',
    'source-ambiguous': 'Source Match Ambiguous',
    'source-unavailable': 'Source Unavailable',
  };
  return labels[status];
}
