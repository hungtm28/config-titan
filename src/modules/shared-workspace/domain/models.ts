import type { TopologyOverrideDelta } from '../../live-event-topology/domain/models';
import type { DriveSourceConfiguration } from '../../live-event-topology/server/drive-sync-manager';

export type LifecycleState = 'active' | 'ended' | 'deleted';

export interface WorkspaceLifecycleEntry {
  eventId: string;
  identityKey: string | null;
  checklistDate: string | null;
  status: LifecycleState;
  updatedAt: string;
}

export interface WorkspaceTombstone {
  eventId: string;
  identityKey: string | null;
  deletedAt: string;
}

export interface WorkspaceOverrideEntry {
  eventId: string;
  identityKey: string;
  revision: number;
  delta: TopologyOverrideDelta;
  updatedAt: string;
}

export interface WorkspaceStateDocument {
  schemaVersion: 1;
  revision: number;
  updatedAt: string;
  lifecycle: WorkspaceLifecycleEntry[];
  tombstones: WorkspaceTombstone[];
  overrides: WorkspaceOverrideEntry[];
  sourceConfiguration: DriveSourceConfiguration | null;
}

export type WorkspaceMutation =
  | { type: 'lifecycle'; eventId: string; identityKey?: string; checklistDate?: string; status: LifecycleState }
  | { type: 'override'; eventId: string; identityKey: string; delta: TopologyOverrideDelta }
  | { type: 'source'; configuration: DriveSourceConfiguration };

export class WorkspaceConflictError extends Error {
  constructor(readonly currentRevision: number) {
    super('WORKSPACE_REVISION_CONFLICT');
  }
}
