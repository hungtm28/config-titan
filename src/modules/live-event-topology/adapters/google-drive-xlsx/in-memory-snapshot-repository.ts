import type { ChecklistSnapshotRecord, SnapshotRepository } from '../../ports/snapshot-repository';

const snapshots = new Map<string, ChecklistSnapshotRecord>();

export class InMemorySnapshotRepository implements SnapshotRepository {
  async get(fileId: string) {
    return snapshots.get(fileId);
  }

  async put(fileId: string, record: ChecklistSnapshotRecord) {
    snapshots.set(fileId, record);
  }
}
