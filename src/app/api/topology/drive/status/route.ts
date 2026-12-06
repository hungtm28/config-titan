import { NextResponse } from 'next/server';
import { driveConfigurationStatus } from '@/modules/live-event-topology/adapters/google-drive-xlsx/drive-source';

export async function GET() {
  const configuration = driveConfigurationStatus();
  return NextResponse.json({
    ok: true,
    status: configuration.configured ? 'protected' : 'not-configured',
    hasCredential: configuration.hasCredential,
    hasAllowlist: configuration.hasAllowlist,
    storage: 'in-memory',
    message: configuration.configured
      ? 'Backend đã cấu hình; endpoint Drive yêu cầu xác thực nội bộ.'
      : 'Chưa cấu hình credential/allowlist phía server.',
  });
}
