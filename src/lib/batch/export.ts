import { escapeCsvCell } from '../csv';
import { getBatchCounts } from './engine';
import type { BatchCounts, BatchIssue, BatchRowState, BatchState } from './types';
import { createZipArchive } from './zip';

export const BATCH_SUMMARY_JSON_NAME = 'batch-summary.json';
export const BATCH_SUMMARY_CSV_NAME = 'batch-summary.csv';

export interface BatchDownloadFile {
  rowId: string;
  filename: string;
  content: string;
}

export interface BatchSummaryRow {
  rowId: string;
  row: number;
  status: BatchRowState['status'];
  template: string;
  site: string;
  ipType: string;
  ipOutput: string;
  logo: string;
  logoPosition: string;
  filename: string;
  jobCount: number | null;
  codecs: string[];
  byteLength: number | null;
  attempts: number;
  errors: Array<Pick<BatchIssue, 'code' | 'message'>>;
  warnings: Array<Pick<BatchIssue, 'code' | 'message'>>;
}

export interface BatchSummary {
  counts: BatchCounts;
  rows: BatchSummaryRow[];
}

/** Successful rows only; failed and pending rows never produce a file. */
export function listDownloadableFiles(state: BatchState): BatchDownloadFile[] {
  return state.rows.flatMap((row) =>
    row.status === 'success' && row.result
      ? [{ rowId: row.rowId, filename: row.result.filename, content: row.result.content }]
      : [],
  );
}

/** Summary without generated content, endpoints or template payloads. */
export function buildBatchSummary(state: BatchState): BatchSummary {
  return {
    counts: getBatchCounts(state),
    rows: state.rows.map((row) => ({
      rowId: row.rowId,
      row: row.index + 1,
      status: row.status,
      template: row.input.template,
      site: row.input.site,
      ipType: row.input.ipType,
      ipOutput: row.input.ipOutput,
      logo: row.input.logo ?? '',
      logoPosition: row.input.logoPosition ?? '',
      filename: row.result?.filename ?? '',
      jobCount: row.result?.jobCount ?? null,
      codecs: row.result?.codecs ?? [],
      byteLength: row.result?.byteLength ?? null,
      attempts: row.attempts,
      errors: row.issues
        .filter((issue) => issue.severity === 'error')
        .map(({ code, message }) => ({ code, message })),
      warnings: row.issues
        .filter((issue) => issue.severity === 'warning')
        .map(({ code, message }) => ({ code, message })),
    })),
  };
}

export function buildBatchSummaryJson(state: BatchState): string {
  return JSON.stringify(buildBatchSummary(state), null, 2);
}

export function buildBatchSummaryCsv(state: BatchState): string {
  const header = [
    'Row', 'Status', 'Template', 'Site', 'IP Type', 'IP Output', 'Logo', 'Logo Position',
    'Filename', 'Jobs', 'Codecs', 'Bytes', 'Attempts', 'Errors', 'Warnings',
  ];
  const describe = (issues: Array<Pick<BatchIssue, 'code' | 'message'>>) =>
    issues.map((issue) => `${issue.code}: ${issue.message}`).join(' | ');
  const lines = buildBatchSummary(state).rows.map((row) =>
    [
      String(row.row), row.status, row.template, row.site, row.ipType, row.ipOutput, row.logo,
      row.logoPosition, row.filename, row.jobCount === null ? '' : String(row.jobCount),
      row.codecs.join('/'), row.byteLength === null ? '' : String(row.byteLength),
      String(row.attempts), describe(row.errors), describe(row.warnings),
    ].map(escapeCsvCell).join(','),
  );
  return [header.map(escapeCsvCell).join(','), ...lines].join('\r\n');
}

export interface BatchZipOptions {
  /** Puts each JSON in a folder named after its site (HN/, HCM/). */
  groupBySite?: boolean;
  modified?: Date;
}

/** ZIP of every successful JSON plus the JSON and CSV generation summaries. */
export function buildBatchZip(state: BatchState, options: BatchZipOptions = {}): Uint8Array {
  const rowsById = new Map(state.rows.map((row) => [row.rowId, row]));
  const files = listDownloadableFiles(state);
  return createZipArchive(
    [
      ...files.map((file) => ({
        name: options.groupBySite ? `${rowsById.get(file.rowId)!.input.site}/${file.filename}` : file.filename,
        content: file.content,
      })),
      { name: BATCH_SUMMARY_JSON_NAME, content: buildBatchSummaryJson(state) },
      { name: BATCH_SUMMARY_CSV_NAME, content: buildBatchSummaryCsv(state) },
    ],
    options.modified,
  );
}
