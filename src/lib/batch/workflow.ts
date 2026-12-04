import { applyOutputOverlapWarnings } from './analysis';
import { splitLogicalBatches } from './combinations';
import { BATCH_LIMITS } from './limits';
import type {
  BatchActionResult,
  BatchIssue,
  BatchRowInput,
  BatchRowState,
  BatchState,
} from './types';

export interface BatchWorkflowDeps {
  /** Pre-generation validation of at most one logical batch. */
  validate: (rows: BatchRowInput[]) => Promise<BatchActionResult>;
  /** Generation of at most one request-sized chunk. */
  generate: (rows: BatchRowInput[]) => Promise<BatchActionResult>;
}

export interface BatchWorkflowOptions {
  maxRowsPerBatch?: number;
  maxRowsPerRequest?: number;
  onProgress?: (state: BatchState) => void;
}

const GENERATION_ISSUE_CODES = new Set<BatchIssue['code']>([
  'GENERATION_FAILED',
  'OUTPUT_INVALID',
  'JOB_COUNT_MISMATCH',
  'CODEC_MISSING',
]);

function hasError(issues: BatchIssue[]): boolean {
  return issues.some((issue) => issue.severity === 'error');
}

function toInput(row: BatchRowState): BatchRowInput {
  return { rowId: row.rowId, ...row.input };
}

function replaceRows(state: BatchState, updates: Map<string, BatchRowState>): BatchState {
  return { rows: state.rows.map((row) => updates.get(row.rowId) ?? row) };
}

function failRow(row: BatchRowState, message: string): BatchRowState {
  return {
    ...row,
    status: 'failed',
    attempts: row.attempts + 1,
    issues: [...row.issues, { severity: 'error', code: 'GENERATION_FAILED', message }],
    failure: { phase: 'generation', message },
  };
}

/** Validates rows in logical batches (at most `maxRowsPerBatch` each) and returns one state. */
export async function validateRows(
  inputs: BatchRowInput[],
  deps: BatchWorkflowDeps,
  options: BatchWorkflowOptions = {},
): Promise<BatchState> {
  const rows: BatchRowState[] = [];
  for (const batch of splitLogicalBatches(inputs, options.maxRowsPerBatch ?? BATCH_LIMITS.maxRowsPerBatch)) {
    const result = await deps.validate(batch);
    if (!result.ok) throw new Error(result.message);
    result.state.rows.forEach((row) => rows.push({ ...row, index: rows.length }));
  }
  return { rows };
}

function mergeGeneratedRow(master: BatchRowState, returned: BatchRowState): BatchRowState {
  if (returned.status === 'pending' || returned.status === 'processing') return master;
  if (returned.failure?.phase === 'validation') {
    return { ...master, status: 'failed', issues: returned.issues, failure: returned.failure, result: undefined };
  }

  const carried = master.issues.filter(
    (issue) => issue.code !== 'OUTPUT_ENDPOINT_OVERLAP' && !GENERATION_ISSUE_CODES.has(issue.code),
  );
  const generationIssues = returned.issues.filter((issue) => GENERATION_ISSUE_CODES.has(issue.code));
  return {
    ...master,
    status: returned.status,
    attempts: master.attempts + returned.attempts,
    issues: [...carried, ...generationIssues],
    result: returned.result,
    failure: returned.failure,
    durationMs: returned.durationMs,
  };
}

/**
 * Generates every pending, error-free row in request-sized chunks. A failing chunk or row
 * leaves other rows untouched; rows already Success are never regenerated.
 */
export async function generatePendingRows(
  state: BatchState,
  deps: BatchWorkflowDeps,
  options: BatchWorkflowOptions = {},
): Promise<BatchState> {
  const chunkSize = options.maxRowsPerRequest ?? BATCH_LIMITS.maxRowsPerRequest;
  let current = state;
  const isQueued = (row: BatchRowState) => row.status === 'pending' && !hasError(row.issues);

  while (current.rows.some(isQueued)) {
    const chunk = current.rows.filter(isQueued).slice(0, chunkSize);
    const updates = new Map<string, BatchRowState>();

    try {
      const result = await deps.generate(chunk.map(toInput));
      if (!result.ok) {
        chunk.forEach((row) => updates.set(row.rowId, failRow(row, result.message)));
      } else {
        const returned = new Map(result.state.rows.map((row) => [row.rowId, row]));
        for (const row of chunk) {
          const merged = returned.has(row.rowId)
            ? mergeGeneratedRow(row, returned.get(row.rowId)!)
            : failRow(row, 'The server did not return this row.');
          updates.set(row.rowId, merged);
        }
        // Guard against a response that makes no progress, which would loop forever.
        if (chunk.every((row) => updates.get(row.rowId)?.status === 'pending')) {
          chunk.forEach((row) => updates.set(row.rowId, failRow(row, 'The server returned no result for this row.')));
        }
      }
    } catch {
      chunk.forEach((row) => updates.set(row.rowId, failRow(row, 'The generation request failed.')));
    }

    current = replaceRows(current, updates);
    options.onProgress?.(current);
  }

  return { rows: applyOutputOverlapWarnings(current.rows) };
}

/** Validates then generates all rows. Invalid rows stay Failed; valid rows are still generated. */
export async function runAutomaticBatch(
  inputs: BatchRowInput[],
  deps: BatchWorkflowDeps,
  options: BatchWorkflowOptions = {},
): Promise<BatchState> {
  const validated = await validateRows(inputs, deps, options);
  options.onProgress?.(validated);
  return generatePendingRows(validated, deps, options);
}

/**
 * Re-validates and regenerates only Failed rows. Successful rows keep their results and
 * attempt counts, so their files are not generated again.
 */
export async function retryFailedRows(
  state: BatchState,
  deps: BatchWorkflowDeps,
  options: BatchWorkflowOptions = {},
): Promise<BatchState> {
  const failed = state.rows.filter((row) => row.status === 'failed');
  if (failed.length === 0) return state;

  const revalidated = await validateRows(failed.map(toInput), deps, options);
  const updates = new Map<string, BatchRowState>();
  for (const row of failed) {
    const fresh = revalidated.rows.find((candidate) => candidate.rowId === row.rowId)!;
    updates.set(row.rowId, { ...fresh, index: row.index, attempts: row.attempts });
  }

  const next = replaceRows(state, updates);
  options.onProgress?.(next);
  return generatePendingRows(next, deps, options);
}

export interface BatchPlanSummary {
  expectedFiles: number;
  validCombinations: number;
  invalidCombinations: number;
  warningCount: number;
}

export function summarizePlan(state: BatchState): BatchPlanSummary {
  const invalid = state.rows.filter((row) => hasError(row.issues)).length;
  return {
    expectedFiles: state.rows.length,
    validCombinations: state.rows.length - invalid,
    invalidCombinations: invalid,
    warningCount: state.rows.reduce(
      (sum, row) => sum + row.issues.filter((issue) => issue.severity === 'warning').length,
      0,
    ),
  };
}
