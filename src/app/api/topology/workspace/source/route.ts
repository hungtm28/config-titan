import { NextResponse } from 'next/server';
import { assertAllowedDriveFile, parseDriveFileId } from '@/modules/live-event-topology/adapters/google-drive-xlsx/drive-source';
import { driveSyncManager } from '@/modules/live-event-topology/server/drive-sync-manager';
import { sharedWorkspaceService } from '@/modules/shared-workspace/server/runtime';
import { authorizeWorkspace, sameOriginMutation, workspaceCrossOrigin, workspaceUnauthorized } from '@/modules/shared-workspace/server/security';

export async function POST(request: Request) {
  if (!authorizeWorkspace(request, 'admin')) return workspaceUnauthorized();
  if (!sameOriginMutation(request)) return workspaceCrossOrigin();
  try {
    const body = await request.json() as { expectedRevision?: number; fileUrl?: string; fileId?: string; month?: number; year?: number };
    const fileId = parseDriveFileId(body.fileId?.trim() || body.fileUrl?.trim() || '');
    if (!fileId) throw new Error('DRIVE_INVALID_FILE_ID');
    assertAllowedDriveFile(fileId);
    const month = Number(body.month);
    const year = Number(body.year);
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year)) throw new Error('DRIVE_INVALID_MONTH_YEAR');
    if (!Number.isInteger(body.expectedRevision)) throw new Error('WORKSPACE_INVALID_REVISION');
    const configuration = { fileId, month, year };
    await sharedWorkspaceService().mutate(body.expectedRevision!, { type: 'source', configuration });
    driveSyncManager().configure(configuration);
    return NextResponse.json({ ok: true, state: await sharedWorkspaceService().read() });
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKSPACE_REVISION_CONFLICT') {
      return NextResponse.json({ ok: false, code: 'WORKSPACE_REVISION_CONFLICT', state: await sharedWorkspaceService().read() }, { status: 409 });
    }
    return NextResponse.json({ ok: false, code: error instanceof Error ? error.message : 'WORKSPACE_SOURCE_FAILED' }, { status: 400 });
  }
}
