import { NextResponse } from 'next/server';
import { GoogleDriveRestClient } from '@/modules/live-event-topology/adapters/google-drive-xlsx/google-drive-client';
import { GoogleDriveEventProvider } from '@/modules/live-event-topology/adapters/google-drive-xlsx/google-drive-event-provider';
import { sameOriginMutation, workspaceCrossOrigin } from '@/modules/shared-workspace/server/security';
import { InMemorySnapshotRepository } from '@/modules/live-event-topology/adapters/google-drive-xlsx/in-memory-snapshot-repository';
import { assertAllowedDriveFile, driveConfigurationStatus, parseDriveFileId } from '@/modules/live-event-topology/adapters/google-drive-xlsx/drive-source';
import { authorizeDriveRequest, safeDriveError, unauthorizedDriveResponse } from '@/modules/live-event-topology/adapters/google-drive-xlsx/drive-api-security';

export async function POST(request: Request) {
  if (!authorizeDriveRequest(request, 'viewer')) return unauthorizedDriveResponse();
  if (!sameOriginMutation(request)) return workspaceCrossOrigin();
  try {
    const body = await request.json() as { fileUrl?: string; fileId?: string; month?: number; year?: number };
    const fileId = parseDriveFileId(body.fileId?.trim() || body.fileUrl?.trim() || '');
    if (!fileId) throw new Error('DRIVE_INVALID_FILE_ID');
    assertAllowedDriveFile(fileId);
    const configuration = driveConfigurationStatus();
    if (!configuration.configured) throw new Error('DRIVE_NOT_CONFIGURED');
    const provider = new GoogleDriveEventProvider(
      fileId,
      { sourceId: `google-drive:${fileId}`, selectedMonth: Number(body.month), selectedYear: Number(body.year) },
      new GoogleDriveRestClient(),
      new InMemorySnapshotRepository(),
    );
    const metadata = await provider.testConnection();
    return NextResponse.json({
      ok: true,
      status: 'connected',
      fileId,
      metadata: {
        name: metadata.name,
        mimeType: metadata.mimeType,
        size: metadata.size,
        modifiedTime: metadata.modifiedTime,
        sourceVersion: metadata.md5Checksum ? `md5:${metadata.md5Checksum}` : `version:${metadata.version}`,
      },
    });
  } catch (error) {
    return NextResponse.json(safeDriveError(error), { status: 400 });
  }
}
