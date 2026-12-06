import type { EventProviderSnapshot } from './event-provider';

export interface ChecklistSnapshotRecord {
  snapshot: EventProviderSnapshot;
  sourceVersion: string;
  lastSuccessfulSync: string;
  modifiedTime: string;
}

export interface SnapshotRepository {
  get(fileId: string): Promise<ChecklistSnapshotRecord | undefined>;
  put(fileId: string, record: ChecklistSnapshotRecord): Promise<void>;
}
