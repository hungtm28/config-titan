import { InMemorySnapshotRepository } from '../adapters/google-drive-xlsx/in-memory-snapshot-repository';
import { assertAllowedDriveFile, allowedDriveFileIds, driveConfigurationStatus } from '../adapters/google-drive-xlsx/drive-source';
import { DEFAULT_OPERATIONAL_CUTOFF, retainRollingEvents, reconcileEvents } from '../application/rolling-cache';
import type { ChecklistSnapshotRecord } from '../ports/snapshot-repository';

export type DriveSourceConfiguration = {
  fileId: string;
  month: number;
  year: number;
};

export type DriveSyncStatus = {
  status: 'not-configured' | 'idle' | 'syncing' | 'connected' | 'stale' | 'error' | 'no-data';
  storage: 'in-memory';
  configuredFileId?: string;
  lastAttempt?: string;
  lastSuccess?: string;
  nextSync?: string;
  error?: string;
  stale: boolean;
  eventCount: number;
  sourceVersion?: string;
};

type DriveSyncResult = {
  changed: boolean;
  metadata: import('../adapters/google-drive-xlsx/drive-types').DriveFileMetadata;
  sourceVersion: string;
  snapshot: import('../ports/event-provider').EventProviderSnapshot;
};

type ManagerOptions = {
  intervalMs: number;
  timeoutMs: number;
  maxBackoffMs: number;
  now: () => Date;
  isConfigured?: () => boolean;
  createProvider?: (configuration: DriveSourceConfiguration, repository: InMemorySnapshotRepository) => {
    sync(): Promise<DriveSyncResult>;
  };
};

const repository = new InMemorySnapshotRepository();
const minute = 60_000;

function positiveNumber(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export class DriveSyncManager {
  private configuration?: DriveSourceConfiguration;
  private record?: ChecklistSnapshotRecord;
  private inFlight?: Promise<DriveSyncResult>;
  private timer?: ReturnType<typeof setInterval>;
  private failureCount = 0;
  private activeEventIds = new Set<string>();
  private workspaceBootstrap?: Promise<void>;
  private status: DriveSyncStatus = {
    status: driveConfigurationStatus().configured ? 'idle' : 'not-configured',
    storage: 'in-memory',
    stale: false,
    eventCount: 0,
  };

  constructor(private readonly options: ManagerOptions = {
    intervalMs: positiveNumber(process.env.HEADEND_DRIVE_SYNC_INTERVAL_MS, 5 * minute),
    timeoutMs: positiveNumber(process.env.HEADEND_DRIVE_SYNC_TIMEOUT_MS, 60_000),
    maxBackoffMs: positiveNumber(process.env.HEADEND_DRIVE_SYNC_MAX_BACKOFF_MS, 30 * minute),
    now: () => new Date(),
  }) {}

  configure(configuration: DriveSourceConfiguration) {
    assertAllowedDriveFile(configuration.fileId);
    if (!Number.isInteger(configuration.month) || configuration.month < 1 || configuration.month > 12 || !Number.isInteger(configuration.year)) {
      throw new Error('DRIVE_INVALID_MONTH_YEAR');
    }
    if (this.configuration?.fileId && this.configuration.fileId !== configuration.fileId) {
      const previousFileId = this.configuration.fileId;
      void repository.delete(previousFileId);
      this.record = undefined;
    }
    this.configuration = configuration;
    this.status = { ...this.status, configuredFileId: configuration.fileId };
  }

  getConfiguration() {
    return this.configuration;
  }

  getSnapshot() {
    return this.record?.snapshot;
  }

  getStatus(): DriveSyncStatus {
    return {
      ...this.status,
      configuredFileId: this.configuration?.fileId,
      eventCount: this.record?.snapshot.events.length ?? 0,
      sourceVersion: this.record?.sourceVersion,
    };
  }

  registerActiveEvents(eventIds: readonly string[]) {
    this.activeEventIds = new Set(eventIds);
  }

  start() {
    if (this.timer || !(this.options.isConfigured?.() ?? driveConfigurationStatus().configured)) return;
    if (!this.configuration && process.env.HEADEND_WORKSPACE_STATE_DIR && !this.workspaceBootstrap) {
      this.workspaceBootstrap = this.loadWorkspaceConfiguration();
      void this.workspaceBootstrap.then(() => this.start());
      return;
    }
    if (!this.configuration) {
      const fileId = process.env.HEADEND_DRIVE_DEFAULT_FILE_ID || [...allowedDriveFileIds()][0];
      const now = this.options.now();
      if (fileId) this.configure({
        fileId,
        month: Number(process.env.HEADEND_DRIVE_MONTH ?? now.getMonth() + 1),
        year: Number(process.env.HEADEND_DRIVE_YEAR ?? now.getFullYear()),
      });
    }
    this.scheduleNext(this.options.now());
    this.timer = setInterval(() => {
      if (!this.status.nextSync || Date.parse(this.status.nextSync) > this.options.now().getTime()) return;
      void this.sync('scheduled').catch(() => undefined);
    }, Math.min(this.options.intervalMs, 30_000));
    this.timer.unref?.();
    void this.sync('scheduled').catch(() => undefined);
  }

  private async loadWorkspaceConfiguration() {
    const { sharedWorkspaceService } = await import('../../shared-workspace/server/runtime');
    const state = await sharedWorkspaceService().read();
    const source = state.sourceConfiguration;
    if (source) this.configure(source);
  }

  async sync(trigger: 'manual' | 'scheduled' = 'manual'): Promise<DriveSyncResult> {
    if (this.inFlight) return this.inFlight;
    if (!this.configuration) throw new Error('DRIVE_NOT_CONFIGURED');
    if (!(this.options.isConfigured?.() ?? driveConfigurationStatus().configured)) throw new Error('DRIVE_NOT_CONFIGURED');
    const startedAt = this.options.now().toISOString();
    this.status = { ...this.status, status: 'syncing', lastAttempt: startedAt, error: undefined };
    this.scheduleNext(this.options.now());
    const operation = this.performSync(startedAt, trigger);
    this.inFlight = operation;
    try {
      return await operation;
    } finally {
      if (this.inFlight === operation) this.inFlight = undefined;
    }
  }

  private async performSync(startedAt: string, trigger: 'manual' | 'scheduled'): Promise<DriveSyncResult> {
    try {
      const provider = this.options.createProvider
        ? this.options.createProvider(this.configuration!, repository)
        : await this.createDefaultProvider(this.configuration!);
      const result = await Promise.race([
        provider.sync(),
        new Promise<never>((_, reject) => {
          const timeout = setTimeout(() => reject(new Error('DRIVE_SYNC_TIMEOUT')), this.options.timeoutMs);
          timeout.unref?.();
        }),
      ]);
      const previousEvents = this.record?.snapshot.events ?? [];
      const reconciled = reconcileEvents(previousEvents, result.snapshot.events);
      let activeState = this.activeEventIds;
      let tombstones = new Set<string>();
      if (process.env.HEADEND_WORKSPACE_STATE_DIR) {
        const { sharedWorkspaceService } = await import('../../shared-workspace/server/runtime');
        const workspace = await sharedWorkspaceService().read();
        activeState = new Set(workspace.lifecycle.filter((entry) => entry.status === 'active').map((entry) => entry.eventId));
        tombstones = new Set(workspace.tombstones.flatMap((entry) => [
          entry.eventId,
          ...(entry.identityKey ? [entry.identityKey] : []),
        ]));
      }
      const retained = retainRollingEvents(
        reconciled.filter((event) => !tombstones.has(event.id) && !tombstones.has(event.identityKey)),
        this.options.now(),
        process.env.HEADEND_DRIVE_OPERATIONAL_CUTOFF || DEFAULT_OPERATIONAL_CUTOFF,
        activeState,
      );
      const snapshot = { ...result.snapshot, events: retained, loadedAt: startedAt };
      const record: ChecklistSnapshotRecord = {
        snapshot,
        sourceVersion: result.sourceVersion,
        lastSuccessfulSync: this.options.now().toISOString(),
        modifiedTime: result.metadata.modifiedTime,
      };
      await repository.put(this.configuration!.fileId, record);
      this.record = record;
      this.failureCount = 0;
      this.status = {
        ...this.status,
        status: 'connected',
        lastSuccess: record.lastSuccessfulSync,
        stale: false,
        eventCount: snapshot.events.length,
        sourceVersion: record.sourceVersion,
        error: undefined,
      };
      this.scheduleNext(this.options.now());
      return { ...result, snapshot };
    } catch (error) {
      this.failureCount += 1;
      const code = error instanceof Error ? error.message : 'DRIVE_UNKNOWN';
      this.status = {
        ...this.status,
        status: this.record ? 'stale' : trigger === 'scheduled' ? 'no-data' : 'error',
        error: code,
        stale: Boolean(this.record),
        eventCount: this.record?.snapshot.events.length ?? 0,
      };
      this.scheduleNext(this.options.now());
      throw error;
    }
  }

  private scheduleNext(now: Date) {
    const backoff = Math.min(this.options.intervalMs * 2 ** Math.max(this.failureCount - 1, 0), this.options.maxBackoffMs);
    const delay = this.failureCount > 0 ? backoff : this.options.intervalMs;
    this.status.nextSync = new Date(now.getTime() + delay).toISOString();
  }

  private async createDefaultProvider(configuration: DriveSourceConfiguration) {
    const [{ GoogleDriveRestClient }, { GoogleDriveEventProvider }] = await Promise.all([
      import('../adapters/google-drive-xlsx/google-drive-client'),
      import('../adapters/google-drive-xlsx/google-drive-event-provider'),
    ]);
    return new GoogleDriveEventProvider(
      configuration.fileId,
      {
        sourceId: `google-drive:${configuration.fileId}`,
        selectedMonth: configuration.month,
        selectedYear: configuration.year,
      },
      new GoogleDriveRestClient(),
      repository,
    );
  }
}

const globalManager = globalThis as typeof globalThis & { __headendDriveSyncManager?: DriveSyncManager };

export function driveSyncManager() {
  globalManager.__headendDriveSyncManager ??= new DriveSyncManager();
  return globalManager.__headendDriveSyncManager;
}
