import { NextResponse } from 'next/server';
import { driveConfigurationStatus } from '@/modules/live-event-topology/adapters/google-drive-xlsx/drive-source';
import { readSession } from '@/modules/live-event-topology/server/internal-session';
import { canAccess } from '@/modules/live-event-topology/domain/internal-role';
import { driveSyncManager } from '@/modules/live-event-topology/server/drive-sync-manager';

export async function GET(request: Request) {
  const configuration = driveConfigurationStatus();
  const role = readSession(request);
  const allowed = canAccess(role, 'viewer');
  const manager = driveSyncManager();
  manager.start();
  const status = manager.getStatus();
  return NextResponse.json({
    ok: true,
    status: configuration.configured ? status.status : 'not-configured',
    hasCredential: allowed ? configuration.hasCredential : undefined,
    hasAllowlist: allowed ? configuration.hasAllowlist : undefined,
    storage: status.storage,
    authenticatedRole: role,
    ...(
      allowed
        ? {
            lastAttempt: status.lastAttempt,
            lastSuccess: status.lastSuccess,
            nextSync: status.nextSync,
            error: status.error,
            stale: status.stale,
            eventCount: status.eventCount,
            sourceVersion: status.sourceVersion,
            snapshot: manager.getSnapshot(),
          }
        : { lastAttempt: undefined, lastSuccess: undefined, eventCount: 0 }
    ),
    message: configuration.configured
      ? allowed
        ? status.status === 'no-data'
          ? 'No Data: server chưa có snapshot tốt và Google Drive đang lỗi.'
          : 'Backend Google Drive server-side đang hoạt động.'
        : 'Backend đã cấu hình; status chi tiết yêu cầu đăng nhập nội bộ.'
      : 'Chưa cấu hình credential/allowlist phía server.',
  });
}
