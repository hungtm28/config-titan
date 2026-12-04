import { formatJsonValue } from './json-utils';
import { summarizeComparisonRows } from './diff-engine';
import type {
  ComparisonReportMetadata,
  ComparisonRow,
  ComparisonSummary,
  JobComparisonOverview,
} from './types';

export function createCsvDifferenceReport(
  rows: ComparisonRow[],
  jobOverview?: JobComparisonOverview,
): string {
  const headers = [
    'Job Identifier',
    'Job ID',
    'Source Job',
    'Reference Job',
    'Codec',
    'JSON Path',
    'Source JSON Path',
    'Reference JSON Path',
    'Parameter Name',
    'Source Value',
    'Reference Value',
    'Difference Type',
    'Value Type',
    'Comparison Coverage',
  ];
  const coverage = jobOverview ? `${jobOverview.comparisonCoverage}%` : '';
  const records = rows.map((row) => [
    row.jobIdentifier ?? '',
    row.jobId ?? '',
    row.sourceJob ?? '',
    row.referenceJob ?? '',
    row.codec ?? '',
    row.path,
    row.sourcePath,
    row.referencePath,
    row.parameterName,
    formatJsonValue(row.sourceValue, row.sourcePresent),
    formatJsonValue(row.referenceValue, row.referencePresent),
    row.differenceType,
    row.valueType,
    coverage,
  ]);
  if (jobOverview) {
    for (const entry of jobOverview.entries) {
      if (entry.status === 'paired') continue;
      records.push([
        entry.sourceName && entry.referenceName
          ? `${entry.sourceName} ↔ ${entry.referenceName}`
          : entry.sourceName ?? entry.referenceName ?? '',
        entry.id,
        entry.sourceName ?? '',
        entry.referenceName ?? '',
        entry.codec,
        '',
        '',
        '',
        '',
        '',
        '',
        `Unprocessed: ${entry.status}`,
        '',
        coverage,
      ]);
    }
  }
  return [headers, ...records].map((record) => record.map(escapeCsv).join(',')).join('\r\n');
}

export function createJsonDifferenceReport(
  rows: ComparisonRow[],
  metadata: ComparisonReportMetadata,
): {
  metadata: ComparisonReportMetadata & { generatedAt: string };
  summary: ComparisonSummary;
  rows: ComparisonRow[];
} {
  return {
    metadata: { ...metadata, generatedAt: new Date().toISOString() },
    summary: summarizeComparisonRows(rows),
    rows,
  };
}

function escapeCsv(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}
