import { NextResponse } from 'next/server';
import { sharedWorkspaceService } from '@/modules/shared-workspace/server/runtime';
import { authorizeWorkspace, sameOriginMutation, workspaceCrossOrigin, workspaceUnauthorized } from '@/modules/shared-workspace/server/security';

export async function POST(request: Request) {
  if (!authorizeWorkspace(request, 'operator')) return workspaceUnauthorized();
  if (!sameOriginMutation(request)) return workspaceCrossOrigin();
  try {
    const body = await request.json() as {
      expectedRevision?: number;
      lifecycle?: Array<{ eventId: string; identityKey?: string; status: 'active' | 'ended' | 'deleted'; updatedAt: string; checklistDate?: string }>;
      overrides?: Record<string, unknown>;
    };
    if (!Number.isInteger(body.expectedRevision) || !Array.isArray(body.lifecycle) || !body.overrides || typeof body.overrides !== 'object') {
      return NextResponse.json({ ok: false, code: 'WORKSPACE_INVALID_IMPORT' }, { status: 400 });
    }
    if (body.lifecycle.length > 500 || Object.keys(body.overrides).length > 500) {
      return NextResponse.json({ ok: false, code: 'WORKSPACE_IMPORT_TOO_LARGE' }, { status: 413 });
    }
    await sharedWorkspaceService().importLocal(body.expectedRevision!, { lifecycle: body.lifecycle, overrides: body.overrides });
    return NextResponse.json({ ok: true, state: await sharedWorkspaceService().read() });
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKSPACE_REVISION_CONFLICT') {
      return NextResponse.json({ ok: false, code: 'WORKSPACE_REVISION_CONFLICT', state: await sharedWorkspaceService().read() }, { status: 409 });
    }
    return NextResponse.json({ ok: false, code: 'WORKSPACE_IMPORT_FAILED' }, { status: 400 });
  }
}
