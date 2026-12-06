import { NextResponse } from 'next/server';
import { GoogleDriveRestClient } from '@/modules/live-event-topology/adapters/google-drive-xlsx/google-drive-client';
import { GoogleDriveEventProvider } from '@/modules/live-event-topology/adapters/google-drive-xlsx/google-drive-event-provider';
import { InMemorySnapshotRepository } from '@/modules/live-event-topology/adapters/google-drive-xlsx/in-memory-snapshot-repository';
import { assertAllowedDriveFile, driveConfigurationStatus, parseDriveFileId } from '@/modules/live-event-topology/adapters/google-drive-xlsx/drive-source';
import { authorizeDriveRequest, safeDriveError, unauthorizedDriveResponse } from '@/modules/live-event-topology/adapters/google-drive-xlsx/drive-api-security';

const repository = new InMemorySnapshotRepository();

export async function POST(request: Request) {
  if (!authorizeDriveRequest(request, 'operator')) return unauthorizedDriveResponse();
  try {
    const body = await request.json() as { fileUrl?: string; fileId?: string; month?: number; year?: number };
    const fileId = parseDriveFileId(body.fileId?.trim() || body.fileUrl?.trim() || '');
    if (!fileId) throw new Error('DRIVE_INVALID_FILE_ID');
    assertAllowedDriveFile(fileId);
    if (!driveConfigurationStatus().configured) throw new Error('DRIVE_NOT_CONFIGURED');
    const month = Number(body.month);
    const year = Number(body.year);
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year)) {
      throw new Error('DRIVE_INVALID_MONTH_YEAR');
    }
    const provider = new GoogleDriveEventProvider(
      fileId,
      { sourceId: `google-drive:${fileId}`, selectedMonth: month, selectedYear: year },
      new GoogleDriveRestClient(),
      repository,
    );
    const result = await provider.sync();
    return NextResponse.json({
      ok: true,
      changed: result.changed,
      status: 'connected',
      fileId,
      sourceVersion: result.sourceVersion,
      lastSuccessfulSync: result.snapshot.loadedAt,
      eventCount: result.snapshot.events.length,
      snapshot: result.snapshot,
      storage: 'in-memory',
    });
  } catch (error) {
    return NextResponse.json(safeDriveError(error), { status: 400 });
  }
}
