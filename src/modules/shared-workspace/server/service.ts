import type { WorkspaceMutation, WorkspaceStateDocument } from '../domain/models';
import { WorkspaceConflictError } from '../domain/models';
import { retainWorkspaceState } from '../application/retention';
import { WorkspaceStateRepository } from './repository';

export class SharedWorkspaceService {
  constructor(
    private readonly repository = new WorkspaceStateRepository(),
    private readonly now: () => Date = () => new Date(),
  ) {}

  async read() {
    const loaded = await this.repository.load();
    const retained = retainWorkspaceState(loaded, this.now());
    if (
      retained.lifecycle.length !== loaded.lifecycle.length
      || retained.tombstones.length !== loaded.tombstones.length
      || retained.overrides.length !== loaded.overrides.length
    ) {
      const { state } = await this.repository.update((state) => {
        Object.assign(state, retained);
      });
      return state;
    }
    return loaded;
  }

  async mutate(expectedRevision: number, mutation: WorkspaceMutation) {
    return this.repository.update((state) => {
      const retained = retainWorkspaceState(state, this.now());
      if (retained.revision !== expectedRevision) throw new WorkspaceConflictError(retained.revision);
      const updatedAt = this.now().toISOString();
      if (mutation.type === 'lifecycle') {
        retained.lifecycle = [
          ...retained.lifecycle.filter((entry) => entry.eventId !== mutation.eventId),
          {
            eventId: mutation.eventId,
            identityKey: mutation.identityKey ?? null,
            checklistDate: mutation.checklistDate ?? retained.lifecycle.find((entry) => entry.eventId === mutation.eventId)?.checklistDate ?? null,
            status: mutation.status,
            updatedAt,
          },
        ];
        if (mutation.status === 'deleted') {
          retained.tombstones = [
            ...retained.tombstones.filter((item) => item.eventId !== mutation.eventId),
            { eventId: mutation.eventId, identityKey: mutation.identityKey ?? null, deletedAt: updatedAt },
          ];
        } else {
          retained.tombstones = retained.tombstones.filter((item) => item.eventId !== mutation.eventId);
        }
      }
      if (mutation.type === 'override') {
        const existing = retained.overrides.find((entry) => entry.eventId === mutation.eventId);
        retained.overrides = [
          ...retained.overrides.filter((entry) => entry.eventId !== mutation.eventId),
          {
            eventId: mutation.eventId,
            identityKey: mutation.identityKey,
            revision: (existing?.revision ?? 0) + 1,
            delta: mutation.delta,
            updatedAt,
          },
        ];
      }
      if (mutation.type === 'source') retained.sourceConfiguration = mutation.configuration;
      retained.revision += 1;
      retained.updatedAt = updatedAt;
      Object.assign(state, retained);
    });
  }

  async importLocal(expectedRevision: number, input: {
    lifecycle: Array<{ eventId: string; identityKey?: string; status: 'active' | 'ended' | 'deleted'; updatedAt: string; checklistDate?: string }>;
    overrides: Record<string, unknown>;
  }) {
    return this.repository.update((state) => {
      if (state.revision !== expectedRevision) throw new WorkspaceConflictError(state.revision);
      const updatedAt = this.now().toISOString();
      for (const entry of input.lifecycle) {
        const exists = state.lifecycle.some((item) => item.eventId === entry.eventId);
        if (exists) continue;
        state.lifecycle.push({
          eventId: entry.eventId,
          identityKey: entry.identityKey ?? null,
          checklistDate: entry.checklistDate ?? null,
          status: entry.status,
          updatedAt: entry.updatedAt,
        });
        if (entry.status === 'deleted') {
          state.tombstones.push({ eventId: entry.eventId, identityKey: entry.identityKey ?? null, deletedAt: entry.updatedAt });
        }
      }
      for (const [key, raw] of Object.entries(input.overrides)) {
        if (!raw || typeof raw !== 'object' || !('nodePositions' in raw) || !('eventIdentityKey' in raw)) continue;
        const identityKey = String((raw as { eventIdentityKey?: unknown }).eventIdentityKey ?? '');
        if (!identityKey || state.overrides.some((entry) => entry.identityKey === identityKey)) continue;
        state.overrides.push({
          eventId: key.startsWith('identity:') ? identityKey : key,
          identityKey,
          revision: 1,
          delta: raw as never,
          updatedAt,
        });
      }
      state.revision += 1;
      state.updatedAt = updatedAt;
    });
  }

  snapshotForClient(state?: WorkspaceStateDocument) {
    return state ?? this.repository.load();
  }
}
