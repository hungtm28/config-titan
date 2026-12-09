import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { validateWorkspaceState } from '../domain/schema';
import type { WorkspaceStateDocument } from '../domain/models';

export class WorkspaceStateRepository {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly filePath = defaultWorkspacePath(),
    private readonly now: () => Date = () => new Date(),
  ) {}

  async load(): Promise<WorkspaceStateDocument> {
    try {
      const parsed: unknown = JSON.parse(await readFile(this.filePath, 'utf8'));
      return validateWorkspaceState(parsed);
    } catch (error) {
      if (isNotFound(error)) return emptyState(this.now());
      throw new Error(`WORKSPACE_STATE_LOAD_FAILED:${safeCode(error)}`);
    }
  }

  async update<T>(operation: (state: WorkspaceStateDocument) => T | Promise<T>): Promise<{ state: WorkspaceStateDocument; result: T }> {
    const transaction = this.queue.then(async () => {
      const current = await this.load();
      const result = await operation(current);
      const next = validateWorkspaceState(current);
      await this.atomicWrite(next);
      return { state: next, result };
    });
    this.queue = transaction.catch(() => undefined);
    return transaction;
  }

  private async atomicWrite(state: WorkspaceStateDocument) {
    const directory = resolve(this.filePath, '..');
    await mkdir(directory, { recursive: true });
    const temporary = resolve(directory, `.${basename(this.filePath)}.${process.pid}.${Date.now()}.tmp`);
    await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
    await rename(temporary, this.filePath);
  }
}

export function defaultWorkspacePath() {
  const directory = process.env.HEADEND_WORKSPACE_STATE_DIR;
  if (!directory) throw new Error('WORKSPACE_STATE_DIR_NOT_CONFIGURED');
  return resolve(directory, 'workspace-state.json');
}

export function emptyState(now = new Date()): WorkspaceStateDocument {
  return {
    schemaVersion: 1,
    revision: 0,
    updatedAt: now.toISOString(),
    lifecycle: [],
    tombstones: [],
    overrides: [],
    sourceConfiguration: null,
  };
}

function isNotFound(error: unknown) {
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT');
}

function safeCode(error: unknown) {
  return error instanceof Error ? error.message.replace(/[^A-Z0-9_]/g, '_').slice(0, 48) : 'UNKNOWN';
}
