import { NextResponse } from 'next/server';
import { driveConfigurationStatus, parseDriveFileId } from '@/modules/live-event-topology/adapters/google-drive-xlsx/drive-source';
import { authorizeDriveRequest, safeDriveError, unauthorizedDriveResponse } from '@/modules/live-event-topology/adapters/google-drive-xlsx/drive-api-security';
import { driveSyncManager } from '@/modules/live-event-topology/server/drive-sync-manager';
import { readSession } from '@/modules/live-event-topology/server/internal-session';
import { canAccess } from '@/modules/live-event-topology/domain/internal-role';
import { sameOriginMutation, workspaceCrossOrigin } from '@/modules/shared-workspace/server/security';

export async function POST(request: Request) {
  if (!authorizeDriveRequest(request, 'operator')) return unauthorizedDriveResponse();
  if (!sameOriginMutation(request)) return workspaceCrossOrigin();
  try {
    const body = await request.json() as { fileUrl?: string; fileId?: string; month?: number; year?: number; activeEventIds?: string[] };
    const fileId = parseDriveFileId(body.fileId?.trim() || body.fileUrl?.trim() || '');
    if (!fileId) throw new Error('DRIVE_INVALID_FILE_ID');
    if (!driveConfigurationStatus().configured) throw new Error('DRIVE_NOT_CONFIGURED');
    const month = Number(body.month);
    const year = Number(body.year);
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year)) {
      throw new Error('DRIVE_INVALID_MONTH_YEAR');
    }
    const manager = driveSyncManager();
    manager.start();
    const requestedConfiguration = { fileId, month, year };
    const currentConfiguration = manager.getConfiguration();
    const role = readSession(request);
    const configurationChanged = !currentConfiguration
      || currentConfiguration.fileId !== fileId
      || currentConfiguration.month !== month
      || currentConfiguration.year !== year;
    if (configurationChanged && !canAccess(role, 'admin')) return unauthorizedDriveResponse();
    manager.configure(requestedConfiguration);
    if (body.activeEventIds?.every((id) => typeof id === 'string')) manager.registerActiveEvents(body.activeEventIds);
    const result = await manager.sync('manual');
    const status = manager.getStatus();
    return NextResponse.json({
      ok: true,
      changed: result.changed,
      status: 'connected',
      fileId,
      sourceVersion: result.sourceVersion,
      lastAttempt: status.lastAttempt,
      lastSuccessfulSync: status.lastSuccess,
      nextSync: status.nextSync,
      eventCount: result.snapshot.events.length,
      snapshot: result.snapshot,
      storage: status.storage,
      stale: status.stale,
    });
  } catch (error) {
    const status = driveSyncManager().getStatus();
    return NextResponse.json(
      {
        ...safeDriveError(error),
        status: status.status,
        stale: status.stale,
        lastAttempt: status.lastAttempt,
        lastSuccess: status.lastSuccess,
        nextSync: status.nextSync,
        snapshot: driveSyncManager().getSnapshot(),
      },
      { status: 400 },
    );
  }
}
