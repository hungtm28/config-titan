import { NextResponse } from 'next/server';
import { authorizeDriveRequest, unauthorizedDriveResponse } from '@/modules/live-event-topology/adapters/google-drive-xlsx/drive-api-security';
import { monitoringRuntime } from '@/modules/monitoring-core/server/runtime';

export async function GET(request: Request) {
  if (!authorizeDriveRequest(request, 'viewer')) return unauthorizedDriveResponse();
  return NextResponse.json({
    ok: true,
    source: 'monitoring-core',
    realDevicePolling: false,
    refreshMs: positiveNumber(process.env.HEADEND_MONITORING_UI_REFRESH_MS, 5_000),
    ...(await monitoringRuntime().status()),
  });
}

function positiveNumber(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 1_000 ? parsed : fallback;
}
