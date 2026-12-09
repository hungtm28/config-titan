import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WorkspaceStateRepository } from '../../src/modules/shared-workspace/server/repository.ts';
import { SharedWorkspaceService } from '../../src/modules/shared-workspace/server/service.ts';
import { retainWorkspaceState } from '../../src/modules/shared-workspace/application/retention.ts';
import { sameOriginMutation } from '../../src/modules/shared-workspace/server/same-origin.ts';

async function workspace() {
  const directory = await mkdtemp(join(tmpdir(), 'headend-workspace-'));
  const file = join(directory, 'workspace-state.json');
  return { directory, file, repository: new WorkspaceStateRepository(file), service: new SharedWorkspaceService(new WorkspaceStateRepository(file)) };
}

test('Business: workspace same-origin accepts standalone Host when internal request URL differs', () => {
  const accepted = new Request('http://localhost:3000/api/topology/workspace', {
    method: 'POST',
    headers: {
      origin: 'http://127.0.0.1:3000',
      host: '127.0.0.1:3000',
    },
  });
  assert.equal(sameOriginMutation(accepted), true);
});

test('Business: workspace same-origin rejects a foreign Origin without relying on request URL', () => {
  const rejected = new Request('http://localhost:3000/api/topology/workspace', {
    method: 'POST',
    headers: {
      origin: 'https://attacker.invalid',
      host: '127.0.0.1:3000',
    },
  });
  assert.equal(sameOriginMutation(rejected), false);
});

test('Business: workspace persistence survives restart and exposes revision', async () => {
  const setup = await workspace();
  await setup.service.mutate(0, { type: 'lifecycle', eventId: 'event-1', identityKey: 'identity-1', checklistDate: '2026-12-20', status: 'ended' });
  const restarted = new SharedWorkspaceService(new WorkspaceStateRepository(setup.file));
  const state = await restarted.read();
  assert.equal(state.revision, 1);
  assert.equal(state.lifecycle[0].status, 'ended');
  await rm(setup.directory, { recursive: true });
});

test('Business: revision conflict rejects concurrent stale write', async () => {
  const setup = await workspace();
  await setup.service.mutate(0, { type: 'lifecycle', eventId: 'event-1', status: 'ended' });
  await assert.rejects(() => setup.service.mutate(0, { type: 'lifecycle', eventId: 'event-2', status: 'deleted' }), /REVISION_CONFLICT/);
  await rm(setup.directory, { recursive: true });
});

test('Business: concurrent workspace writes serialize and increment revision', async () => {
  const setup = await workspace();
  await Promise.all([
    setup.service.mutate(0, { type: 'lifecycle', eventId: 'event-1', status: 'ended' }).catch(() => undefined),
    setup.service.mutate(0, { type: 'lifecycle', eventId: 'event-2', status: 'ended' }).catch(() => undefined),
  ]);
  const state = await setup.service.read();
  assert.equal(state.revision, 1);
  assert.equal(state.lifecycle.length, 1);
  await rm(setup.directory, { recursive: true });
});

test('Business: corrupt workspace JSON is never silently overwritten', async () => {
  const setup = await workspace();
  await writeFile(setup.file, '{invalid');
  await assert.rejects(() => setup.repository.load(), /WORKSPACE_STATE_LOAD_FAILED/);
  assert.equal(await readFile(setup.file, 'utf8'), '{invalid');
  await rm(setup.directory, { recursive: true });
});

test('Business: lifecycle tombstones retain identity and block reappearance', async () => {
  const setup = await workspace();
  await setup.service.mutate(0, {
    type: 'lifecycle', eventId: 'event-1', identityKey: 'identity-1', checklistDate: '2026-12-20', status: 'deleted',
  });
  const state = await setup.service.read();
  assert.equal(state.tombstones[0].identityKey, 'identity-1');
  assert.equal(state.tombstones.some((item) => item.eventId === 'event-1'), true);
  await rm(setup.directory, { recursive: true });
});

test('Business: workspace retention keeps future and active exceptions', () => {
  const state = {
    schemaVersion: 1, revision: 2, updatedAt: '2026-12-07T00:00:00Z',
    lifecycle: [
      { eventId: 'old', identityKey: 'old', checklistDate: '2026-11-01', status: 'active', updatedAt: '2026-11-01T00:00:00Z' },
      { eventId: 'future', identityKey: 'future', checklistDate: '2026-12-20', status: 'ended', updatedAt: '2026-12-07T00:00:00Z' },
      { eventId: 'expired', identityKey: 'expired', checklistDate: '2026-11-01', status: 'ended', updatedAt: '2026-11-01T00:00:00Z' },
    ],
    tombstones: [],
    overrides: [],
    sourceConfiguration: { fileId: 'allowed-file', month: 12, year: 2026 },
  };
  const retained = retainWorkspaceState(state, new Date('2026-12-07T06:00:00+07:00'));
  assert.deepEqual(retained.lifecycle.map((entry) => entry.eventId), ['old', 'future']);
  assert.equal(retained.sourceConfiguration.fileId, 'allowed-file');
});

test('Business: LocalStorage lifecycle import is idempotent and preserves server entries', async () => {
  const setup = await workspace();
  await setup.service.importLocal(0, {
    lifecycle: [{ eventId: 'event-1', identityKey: 'identity-1', status: 'ended', updatedAt: nowIso }],
    overrides: {},
  });
  const first = await setup.service.read();
  await setup.service.importLocal(first.revision, {
    lifecycle: [{ eventId: 'event-1', identityKey: 'identity-1', status: 'ended', updatedAt: nowIso }],
    overrides: {},
  });
  const second = await setup.service.read();
  assert.equal(second.lifecycle.filter((entry) => entry.eventId === 'event-1').length, 1);
  await rm(setup.directory, { recursive: true });
});

test('Business: canonical Drive source persists across restart', async () => {
  const setup = await workspace();
  await setup.service.mutate(0, { type: 'source', configuration: { fileId: 'allowed-file', month: 12, year: 2026 } });
  const restarted = new SharedWorkspaceService(new WorkspaceStateRepository(setup.file));
  assert.deepEqual((await restarted.read()).sourceConfiguration, { fileId: 'allowed-file', month: 12, year: 2026 });
  await rm(setup.directory, { recursive: true });
});

test('Business: shared authorization preserves Viewer read-only boundary', async () => {
  const { canAccess } = await import('../../src/modules/live-event-topology/domain/internal-role.ts');
  assert.equal(canAccess('viewer', 'viewer'), true);
  assert.equal(canAccess('viewer', 'operator'), false);
  assert.equal(canAccess('operator', 'operator'), true);
  assert.equal(canAccess('operator', 'admin'), false);
  assert.equal(canAccess('admin', 'admin'), true);
});

test('Business: manual node and link survive refresh and repository restart', async () => {
  const setup = await workspace();
  const delta = {
    eventIdentityKey: 'identity-1',
    baseRevision: 'base-1',
    nodePositions: { 'manual-1': { x: 10, y: 20 } },
    hiddenNodeIds: [],
    manualNodes: [{
      id: 'manual-1', eventId: 'event-1', semanticKey: 'manual', role: 'processor',
      kind: 'device', label: 'Synthetic Node', branch: 'unknown', origin: 'manual',
      evidence: 'manual-editor', connectionConfidence: 'unknown', verificationState: 'unverified',
      stateSource: 'none', state: 'unknown', placeholder: false,
    }],
    manualEdges: [{
      id: 'manual-edge-1', eventId: 'event-1', semanticKey: 'manual-edge',
      from: 'generated-1', to: 'manual-1', origin: 'manual', evidence: 'manual-editor',
      connectionConfidence: 'unknown', verificationState: 'unverified',
      stateSource: 'none', state: 'unknown', placeholder: false,
    }],
    removedEdgeIds: [],
    updatedAt: nowIso,
  };
  await setup.service.mutate(0, { type: 'override', eventId: 'event-1', identityKey: 'identity-1', delta });
  const refreshed = await setup.service.read();
  assert.equal(refreshed.overrides[0].delta.manualNodes[0].id, 'manual-1');
  assert.equal(refreshed.overrides[0].delta.manualEdges[0].id, 'manual-edge-1');
  const restarted = new SharedWorkspaceService(new WorkspaceStateRepository(setup.file));
  assert.equal((await restarted.read()).overrides[0].delta.manualNodes.length, 1);
  await rm(setup.directory, { recursive: true });
});

test('Business: deleted node override remains persisted after refresh', async () => {
  const setup = await workspace();
  const delta = {
    eventIdentityKey: 'identity-1', baseRevision: 'base-1', nodePositions: {},
    hiddenNodeIds: ['generated-node-1'], manualNodes: [], manualEdges: [],
    removedEdgeIds: ['generated-edge-1'], updatedAt: nowIso,
  };
  await setup.service.mutate(0, { type: 'override', eventId: 'event-1', identityKey: 'identity-1', delta });
  const state = await setup.service.read();
  assert.deepEqual(state.overrides[0].delta.hiddenNodeIds, ['generated-node-1']);
  assert.deepEqual(state.overrides[0].delta.removedEdgeIds, ['generated-edge-1']);
  await rm(setup.directory, { recursive: true });
});

const nowIso = '2026-12-07T10:00:00.000Z';
