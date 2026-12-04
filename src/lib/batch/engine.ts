import type { ConfiguratorValues } from '../definitions';
import { buildConfiguratorFilename } from '../configurator-options';
import { OutputIntegrityError, applyOutputOverlapWarnings, inspectGeneratedOutput } from './analysis';
import { BATCH_LIMITS, BatchLimitError } from './limits';
import type {
  BatchCounts,
  BatchEngineDeps,
  BatchIssue,
  BatchRowInput,
  BatchRowState,
  BatchRunOptions,
  BatchState,
} from './types';
import { findTemplateEntry, normalizeBatchInput, validateBatchRows } from './validation';

const textEncoder = new TextEncoder();

function hasError(issues: BatchIssue[]): boolean {
  return issues.some((issue) => issue.severity === 'error');
}

function describeValidationFailure(issues: BatchIssue[]): string {
  const errors = issues.filter((issue) => issue.severity === 'error');
  return `Validation failed: ${errors.map((issue) => issue.message).join(' ')}`;
}

function clampConcurrency(requested?: number): number {
  const value = Number.isInteger(requested) && (requested as number) > 0
    ? (requested as number)
    : BATCH_LIMITS.defaultConcurrency;
  return Math.min(value, BATCH_LIMITS.maxConcurrency);
}

function checkRowLimit(count: number, options: BatchRunOptions): void {
  const maxRows = options.maxRows ?? BATCH_LIMITS.maxRowsPerBatch;
  if (count === 0) throw new BatchLimitError('A batch needs at least one row.');
  if (count > maxRows) {
    throw new BatchLimitError(`A batch is limited to ${maxRows} rows; received ${count}.`);
  }
}

function applyValidation(row: BatchRowState, issues: BatchIssue[]): BatchRowState {
  const { result: _result, failure: _failure, durationMs: _durationMs, ...rest } = row;
  if (hasError(issues)) {
    return {
      ...rest,
      status: 'failed',
      issues,
      failure: { phase: 'validation', message: describeValidationFailure(issues) },
    };
  }
  return { ...rest, status: 'pending', issues };
}

export type BatchRowInputLike = BatchRowInput | Record<string, unknown>;

/** Builds row states and runs pre-generation validation. No row is generated here. */
export function createBatchState(
  inputs: BatchRowInputLike[],
  deps: Pick<BatchEngineDeps, 'catalog' | 'ipMappingRules'>,
  options: BatchRunOptions = {},
): BatchState {
  checkRowLimit(inputs.length, options);
  const rowsForValidation = inputs.map((input, index) => {
    const requestedId = (input as Record<string, unknown> | undefined)?.rowId;
    return {
      rowId: typeof requestedId === 'string' && requestedId ? requestedId : `row-${index + 1}`,
      input: normalizeBatchInput(input),
    };
  });
  const issues = validateBatchRows(rowsForValidation, deps);

  return {
    rows: rowsForValidation.map((row, index) =>
      applyValidation(
        { rowId: row.rowId, index, input: row.input, status: 'pending', attempts: 0, issues: [] },
        issues[index],
      ),
    ),
  };
}

async function runPool<T>(
  items: T[],
  limit: number,
  shouldStop: () => boolean,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const lanes = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length && !shouldStop()) {
      const item = items[next];
      next += 1;
      await worker(item);
    }
  });
  await Promise.all(lanes);
}

async function generateRow(
  row: BatchRowState,
  deps: BatchEngineDeps,
  now: () => number,
): Promise<BatchRowState> {
  const started = now();
  const attempts = row.attempts + 1;
  const entry = findTemplateEntry(deps.catalog, row.input.template);
  const fail = (phase: 'generation' | 'integrity', message: string, code: BatchIssue['code']): BatchRowState => ({
    ...row,
    status: 'failed',
    attempts,
    durationMs: now() - started,
    issues: [...row.issues, { severity: 'error', code, message }],
    failure: { phase, message },
  });

  if (!entry) return fail('generation', 'Template is not in the catalog.', 'TEMPLATE_NOT_FOUND');

  let content: string;
  try {
    const values: ConfiguratorValues = { ...row.input };
    content = await deps.generate(values);
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : 'Generation failed.';
    return fail('generation', message, 'GENERATION_FAILED');
  }

  try {
    const inspection = inspectGeneratedOutput(content, entry);
    return {
      ...row,
      status: 'success',
      attempts,
      durationMs: now() - started,
      result: {
        filename: buildConfiguratorFilename(row.input),
        content,
        byteLength: textEncoder.encode(content).length,
        template: {
          filename: entry.filename,
          displayName: entry.displayName,
          templateRevision: entry.templateRevision,
          contentHash: entry.contentHash,
        },
        ...inspection,
      },
    };
  } catch (caught) {
    if (caught instanceof OutputIntegrityError) return fail('integrity', caught.message, caught.code);
    return fail('integrity', 'Generated output could not be inspected.', 'OUTPUT_INVALID');
  }
}

async function processPendingRows(
  state: BatchState,
  deps: BatchEngineDeps,
  options: BatchRunOptions,
  now: () => number,
  only?: Set<string>,
): Promise<BatchState> {
  const rows = [...state.rows];
  const queue = rows.filter(
    (row) => row.status === 'pending' && !hasError(row.issues) && (!only || only.has(row.rowId)),
  );
  const maxOutputBytes = options.maxOutputBytes ?? BATCH_LIMITS.maxOutputBytesPerRequest;
  let outputBytes = rows.reduce((sum, row) => sum + (row.result?.byteLength ?? 0), 0);

  await runPool(
    queue,
    clampConcurrency(options.concurrency),
    () => outputBytes >= maxOutputBytes,
    async (row) => {
      rows[row.index] = { ...row, status: 'processing' };
      options.onRowUpdate?.(rows[row.index]);
      const finished = await generateRow(row, deps, now);
      rows[row.index] = finished;
      outputBytes += finished.result?.byteLength ?? 0;
      options.onRowUpdate?.(finished);
    },
  );

  return { rows: applyOutputOverlapWarnings(rows) };
}

/** Validates and generates a batch. Row failures never discard results of other rows. */
export async function runBatch(
  inputs: BatchRowInputLike[],
  deps: BatchEngineDeps,
  options: BatchRunOptions = {},
): Promise<BatchState> {
  const state = createBatchState(inputs, deps, options);
  state.rows.forEach((row) => options.onRowUpdate?.(row));
  return processPendingRows(state, deps, options, Date.now);
}

/** Generates rows that were left Pending (for example by the output budget). */
export async function resumePendingRows(
  state: BatchState,
  deps: BatchEngineDeps,
  options: BatchRunOptions = {},
): Promise<BatchState> {
  return processPendingRows(state, deps, options, Date.now);
}

export interface RetryOptions extends BatchRunOptions {
  /** Restrict the retry to these rows; defaults to every Failed row. */
  rowIds?: string[];
  /** Explicit user edits for Failed rows. Inputs are otherwise never changed. */
  replacements?: Record<string, BatchRowInput>;
}

/**
 * Re-validates against the current catalog and regenerates Failed rows. Successful rows keep
 * their results untouched; replacements are applied only to rows being retried.
 */
export async function retryFailedRows(
  state: BatchState,
  deps: BatchEngineDeps,
  options: RetryOptions = {},
): Promise<BatchState> {
  const selected = new Set(
    state.rows
      .filter((row) => row.status === 'failed' && (!options.rowIds || options.rowIds.includes(row.rowId)))
      .map((row) => row.rowId),
  );

  const candidateRows = state.rows.map((row) => {
    const replacement = options.replacements?.[row.rowId];
    return selected.has(row.rowId) && replacement ? { ...row, input: normalizeBatchInput(replacement) } : row;
  });
  const validation = validateBatchRows(
    candidateRows.map((row) => ({ rowId: row.rowId, input: row.input })),
    deps,
  );

  const rows = candidateRows.map((row, index) =>
    selected.has(row.rowId) ? applyValidation(row, validation[index]) : row,
  );
  for (const row of rows) {
    if (selected.has(row.rowId)) options.onRowUpdate?.(row);
  }

  return processPendingRows({ rows }, deps, options, Date.now, selected);
}

export function getBatchCounts(state: BatchState): BatchCounts {
  const counts: BatchCounts = {
    total: state.rows.length,
    pending: 0,
    processing: 0,
    success: 0,
    failed: 0,
    errors: 0,
    warnings: 0,
  };
  for (const row of state.rows) {
    counts[row.status] += 1;
    for (const issue of row.issues) {
      if (issue.severity === 'error') counts.errors += 1;
      else counts.warnings += 1;
    }
  }
  return counts;
}
