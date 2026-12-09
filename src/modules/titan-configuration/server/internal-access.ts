import 'server-only';

import { NextResponse } from 'next/server';
import { readSession } from '@/modules/live-event-topology/server/internal-session';
import { canAccess, type InternalRole } from '@/modules/live-event-topology/domain/internal-role';

export function authorizeTitanConfiguration(
  request: Request,
  requiredRole: InternalRole = 'viewer',
) {
  if (process.env.VERCEL) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          ok: false,
          code: 'TITAN_CONFIGURATION_INTERNAL_ONLY',
          message: 'TITAN configuration integration is unavailable on public deployments.',
        },
        { status: 404 },
      ),
    };
  }
  const role = readSession(request);
  if (!canAccess(role, requiredRole)) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          ok: false,
          code: 'TITAN_CONFIGURATION_UNAUTHORIZED',
          message: `An internal ${requiredRole} session is required.`,
        },
        { status: 401 },
      ),
    };
  }
  return { ok: true as const, role };
}

