import { NextResponse } from 'next/server';
import { driveConfigurationStatus } from '@/modules/live-event-topology/adapters/google-drive-xlsx/drive-source';
import { readSession } from '@/modules/live-event-topology/server/internal-session';

export async function GET(request: Request) {
  const configuration = driveConfigurationStatus();
  const role = readSession(request);
  return NextResponse.json({
    ok: true,
    status: configuration.configured ? 'protected' : 'not-configured',
    hasCredential: configuration.hasCredential,
    hasAllowlist: configuration.hasAllowlist,
    storage: 'in-memory',
    authenticatedRole: role,
    message: configuration.configured
      ? 'Backend đã cấu hình; endpoint Drive yêu cầu xác thực nội bộ.'
      : 'Chưa cấu hình credential/allowlist phía server.',
  });
}
