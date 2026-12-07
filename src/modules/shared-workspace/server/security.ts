import { NextResponse } from 'next/server';
import { readSession } from '../../live-event-topology/server/internal-session';
import { canAccess, type InternalRole } from '../../live-event-topology/domain/internal-role';

export function authorizeWorkspace(request: Request, role: InternalRole = 'viewer') {
  return canAccess(readSession(request), role);
}

export function workspaceUnauthorized() {
  return NextResponse.json({ ok: false, code: 'WORKSPACE_UNAUTHORIZED' }, { status: 401 });
}

export function sameOriginMutation(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  return new URL(origin).host === new URL(request.url).host;
}

export function workspaceCrossOrigin() {
  return NextResponse.json({ ok: false, code: 'WORKSPACE_CROSS_ORIGIN' }, { status: 403 });
}
