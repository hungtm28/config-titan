'use server';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { generateJson } from './actions';
import { createBatchState, runBatch } from './batch/engine';
import { BATCH_LIMITS, BatchLimitError } from './batch/limits';
import type { BatchActionResult, BatchEngineDeps } from './batch/types';
import ipMappingRules from './ip-mapping-rules.json';
import { parseTemplateCatalog } from './template-catalog';

const RowsSchema = z.array(z.record(z.unknown()));

async function loadDeps(): Promise<BatchEngineDeps> {
  const catalogPath = path.join(process.cwd(), 'public', 'templates', 'index.json');
  const catalog = parseTemplateCatalog(JSON.parse(await readFile(catalogPath, 'utf8')) as unknown);
  return { catalog, ipMappingRules, generate: generateJson };
}

function toFailure(error: unknown): BatchActionResult {
  if (error instanceof BatchLimitError) return { ok: false, message: error.message };
  console.error('Batch action failed.');
  return { ok: false, message: 'Batch request could not be processed.' };
}

/** Pre-generation validation for a whole batch (up to the batch row limit). Nothing is generated. */
export async function validateBatch(rows: unknown): Promise<BatchActionResult> {
  try {
    const parsed = RowsSchema.safeParse(rows);
    if (!parsed.success) return { ok: false, message: 'Batch rows are malformed.' };
    return { ok: true, state: createBatchState(parsed.data, await loadDeps()) };
  } catch (error) {
    return toFailure(error);
  }
}

/**
 * Generates one request-sized chunk of rows. Larger batches are split by the caller; rows
 * beyond the output budget are returned Pending so the caller can send them again.
 */
export async function generateBatchChunk(rows: unknown): Promise<BatchActionResult> {
  try {
    const parsed = RowsSchema.safeParse(rows);
    if (!parsed.success) return { ok: false, message: 'Batch rows are malformed.' };
    const state = await runBatch(parsed.data, await loadDeps(), {
      maxRows: BATCH_LIMITS.maxRowsPerRequest,
    });
    return { ok: true, state };
  } catch (error) {
    return toFailure(error);
  }
}
