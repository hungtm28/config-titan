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
  ignoredPaths: string[] = [],
  ignoredRows: ComparisonRow[] = [],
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
    'Ignore State',
    'Applied Ignore Rules',
    'Match Reason',
  ];
  const coverage = jobOverview ? `${jobOverview.comparisonCoverage}%` : '';
  const rules = [...new Set(ignoredPaths)].join(' | ');
  const toRecord = (row: ComparisonRow, ignoreState: string) => [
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
    ignoreState,
    rules,
    jobOverview?.entries.find((entry) => entry.id === row.jobId)?.matchReason ?? '',
  ];
  const records = rows.map((row) => toRecord(row, 'Compared'));
  records.push(...ignoredRows.map((row) => toRecord(row, `Ignored: ${(row.ignoredByRule ?? []).join(' | ')}`)));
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
        rules,
        entry.matchReason ?? '',
      ]);
    }
  }
  return [headers, ...records].map((record) => record.map(escapeCsv).join(',')).join('\r\n');
}

export function createJsonDifferenceReport(
  rows: ComparisonRow[],
  metadata: ComparisonReportMetadata,
  ignoredRows: ComparisonRow[] = [],
  ignoredValueCount = 0,
): {
  metadata: ComparisonReportMetadata & { generatedAt: string };
  summary: ComparisonSummary;
  ignoredValueCount: number;
  rows: ComparisonRow[];
  ignoredRows: ComparisonRow[];
} {
  return {
    metadata: { ...metadata, generatedAt: new Date().toISOString() },
    summary: summarizeComparisonRows(rows),
    ignoredValueCount,
    rows,
    ignoredRows,
  };
}

function escapeCsv(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}
