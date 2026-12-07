import { NextResponse } from 'next/server';
import { sharedWorkspaceService } from '@/modules/shared-workspace/server/runtime';
import { authorizeWorkspace, sameOriginMutation, workspaceCrossOrigin, workspaceUnauthorized } from '@/modules/shared-workspace/server/security';
import { workspaceMutationSchema } from '@/modules/shared-workspace/domain/schema';

export async function GET(request: Request) {
  if (!authorizeWorkspace(request, 'viewer')) return workspaceUnauthorized();
  try {
    const state = await sharedWorkspaceService().read();
    return NextResponse.json({
      ok: true,
      state,
      refreshMs: positiveNumber(process.env.HEADEND_WORKSPACE_REFRESH_MS, 5_000),
    });
  } catch {
    return NextResponse.json({ ok: false, code: 'WORKSPACE_UNAVAILABLE', state: null }, { status: 503 });
  }

  function positiveNumber(value: string | undefined, fallback: number) {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 1_000 ? parsed : fallback;
  }
}

export async function POST(request: Request) {
  if (!authorizeWorkspace(request, 'operator')) return workspaceUnauthorized();
  if (!sameOriginMutation(request)) return workspaceCrossOrigin();
  try {
    const body = await request.json() as { expectedRevision?: number; mutation?: unknown };
    if (!Number.isInteger(body.expectedRevision) || !body.mutation || typeof body.mutation !== 'object') {
      return NextResponse.json({ ok: false, code: 'WORKSPACE_INVALID_REQUEST' }, { status: 400 });
    }
    const mutation = workspaceMutationSchema.parse(body.mutation) as unknown as import('@/modules/shared-workspace/domain/models').WorkspaceMutation;
    await sharedWorkspaceService().mutate(body.expectedRevision!, mutation);
    return NextResponse.json({ ok: true, state: await sharedWorkspaceService().read() });
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKSPACE_REVISION_CONFLICT') {
      return NextResponse.json({
        ok: false,
        code: 'WORKSPACE_REVISION_CONFLICT',
        state: await sharedWorkspaceService().read(),
      }, { status: 409 });
    }
    return NextResponse.json({ ok: false, code: error instanceof Error ? error.message : 'WORKSPACE_UNAVAILABLE' }, { status: 400 });
  }
}
