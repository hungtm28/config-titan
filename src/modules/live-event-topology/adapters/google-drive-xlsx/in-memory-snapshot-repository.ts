import type { ChecklistSnapshotRecord, SnapshotRepository } from '../../ports/snapshot-repository';

const snapshots = new Map<string, ChecklistSnapshotRecord>();

export class InMemorySnapshotRepository implements SnapshotRepository {
  async get(fileId: string) {
    return snapshots.get(fileId);
  }

  async put(fileId: string, record: ChecklistSnapshotRecord) {
    snapshots.set(fileId, record);
  }

  async delete(fileId: string) {
    snapshots.delete(fileId);
  }

  async clearExpired(fileId: string, validVersions: ReadonlySet<string>) {
    const record = snapshots.get(fileId);
    if (record && !validVersions.has(record.sourceVersion)) snapshots.delete(fileId);
  }
}
