import { NextResponse } from 'next/server';
import {
  authenticatePassphrase,
  clearSessionCookie,
  createSessionCookie,
  internalSessionConfiguration,
  readSession,
} from '@/modules/live-event-topology/server/internal-session';
import { sameOriginMutation, workspaceCrossOrigin } from '@/modules/shared-workspace/server/security';

export async function GET(request: Request) {
  const role = readSession(request);
  return NextResponse.json({
    configured: internalSessionConfiguration(),
    authenticated: Boolean(role),
    role,
  });
}

export async function POST(request: Request) {
  if (!sameOriginMutation(request)) return workspaceCrossOrigin();
  if (!internalSessionConfiguration()) {
    return NextResponse.json(
      { authenticated: false, message: 'Internal session chưa được cấu hình ở server.' },
      { status: 503 },
    );
  }
  const body = await request.json() as { passphrase?: string };
  const role = authenticatePassphrase(body.passphrase ?? '');
  if (!role) {
    return NextResponse.json(
      { authenticated: false, message: 'Passphrase không hợp lệ.' },
      { status: 401 },
    );
  }
  return new NextResponse(
    JSON.stringify({ authenticated: true, role }),
    { status: 200, headers: { 'Content-Type': 'application/json', 'Set-Cookie': createSessionCookie(role) } },
  );
}

export async function DELETE(request: Request) {
  if (!sameOriginMutation(request)) return workspaceCrossOrigin();
  return new NextResponse(
    JSON.stringify({ authenticated: false }),
    { status: 200, headers: { 'Content-Type': 'application/json', 'Set-Cookie': clearSessionCookie() } },
  );
}
