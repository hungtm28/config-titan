import type { EventProvider, EventProviderSnapshot } from '../../ports/event-provider';
import type { XlsxParseOptions } from '../../ports/xlsx-parser';
import type { XlsxParser } from '../../ports/xlsx-parser';
import type { SnapshotRepository } from '../../ports/snapshot-repository';
import { WorkbookXlsxParser } from '../local-xlsx/xlsx-parser';
import type { DriveClient, DriveFileMetadata } from './drive-types';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export type DriveSyncResult = {
  changed: boolean;
  metadata: DriveFileMetadata;
  sourceVersion: string;
  snapshot: EventProviderSnapshot;
};

export class GoogleDriveEventProvider implements EventProvider {
  readonly id = 'google-drive-xlsx';

  constructor(
    private readonly fileId: string,
    private readonly options: XlsxParseOptions,
    private readonly client: DriveClient,
    private readonly repository: SnapshotRepository,
    private readonly maxBytes = Number(process.env.HEADEND_DRIVE_MAX_BYTES ?? 10 * 1024 * 1024),
    private readonly parser: XlsxParser = new WorkbookXlsxParser(),
  ) {}

  private version(metadata: DriveFileMetadata) {
    return metadata.md5Checksum
      ? `md5:${metadata.md5Checksum}`
      : `version:${metadata.version}:modified:${metadata.modifiedTime}:size:${metadata.size}`;
  }

  async testConnection() {
    const metadata = await this.client.getMetadata(this.fileId);
    this.validateMetadata(metadata);
    return metadata;
  }

  async sync(): Promise<DriveSyncResult> {
    const metadata = await this.client.getMetadata(this.fileId);
    this.validateMetadata(metadata);
    const sourceVersion = this.version(metadata);
    const previous = await this.repository.get(this.fileId);
    if (previous?.sourceVersion === sourceVersion) {
      return { changed: false, metadata, sourceVersion, snapshot: previous.snapshot };
    }
    const bytes = await this.client.downloadXlsx(this.fileId, this.maxBytes);
    const parsed = await this.parser.parseBytes(bytes, this.options);
    if (parsed.events.length === 0) {
      throw new Error('DRIVE_PARSE_NO_EVENTS');
    }
    const snapshot: EventProviderSnapshot = {
      revision: sourceVersion,
      loadedAt: new Date().toISOString(),
      events: parsed.events,
    };
    const record = {
      snapshot,
      sourceVersion,
      lastSuccessfulSync: snapshot.loadedAt,
      modifiedTime: metadata.modifiedTime,
    };
    await this.repository.put(this.fileId, record);
    return { changed: true, metadata, sourceVersion, snapshot };
  }

  async loadEvents() {
    return (await this.sync()).snapshot;
  }

  private validateMetadata(metadata: DriveFileMetadata) {
    if (metadata.mimeType !== XLSX_MIME) throw new Error('DRIVE_NOT_XLSX');
    if (!Number.isFinite(metadata.size) || metadata.size <= 0) throw new Error('DRIVE_INVALID_SIZE');
    if (metadata.size > this.maxBytes) throw new Error('DRIVE_FILE_TOO_LARGE');
  }
}
