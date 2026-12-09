import { z } from 'zod';
import type { WorkspaceStateDocument } from './models';

const sourceConfiguration = z.object({
  fileId: z.string().min(1),
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
});

const lifecycle = z.object({
  eventId: z.string().min(1),
  identityKey: z.string().nullable(),
  checklistDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  status: z.enum(['active', 'ended', 'deleted']),
  updatedAt: z.string().datetime({ offset: true }),
});

const tombstone = z.object({
  eventId: z.string().min(1),
  identityKey: z.string().nullable(),
  deletedAt: z.string().datetime({ offset: true }),
});

const overrideDelta = z.object({
  eventIdentityKey: z.string(),
  baseRevision: z.string(),
  nodePositions: z.record(z.object({ x: z.number(), y: z.number() })),
  hiddenNodeIds: z.array(z.string()),
  manualNodes: z.array(z.record(z.unknown())),
  manualEdges: z.array(z.record(z.unknown())),
  removedEdgeIds: z.array(z.string()),
  updatedAt: z.string(),
});

export const workspaceStateSchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.number().int().min(0),
  updatedAt: z.string().datetime({ offset: true }),
  lifecycle: z.array(lifecycle),
  tombstones: z.array(tombstone),
  overrides: z.array(z.object({
    eventId: z.string(),
    identityKey: z.string(),
    revision: z.number().int().min(1),
    delta: overrideDelta,
    updatedAt: z.string().datetime({ offset: true }),
  })),
  sourceConfiguration: sourceConfiguration.nullable(),
});

export const workspaceMutationSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('lifecycle'),
    eventId: z.string().min(1),
    identityKey: z.string().optional(),
    checklistDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    status: z.enum(['active', 'ended', 'deleted']),
  }),
  z.object({
    type: z.literal('override'),
    eventId: z.string().min(1),
    identityKey: z.string().min(1),
    delta: overrideDelta,
  }),
  z.object({ type: z.literal('source'), configuration: sourceConfiguration }),
]);

export function validateWorkspaceState(value: unknown): WorkspaceStateDocument {
  return workspaceStateSchema.parse(value) as unknown as WorkspaceStateDocument;
}
