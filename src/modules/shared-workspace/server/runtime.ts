import 'server-only';

import { SharedWorkspaceService } from './service';

const globalRuntime = globalThis as typeof globalThis & { __headendWorkspaceService?: SharedWorkspaceService };

export function sharedWorkspaceService() {
  if (!process.env.HEADEND_WORKSPACE_STATE_DIR) throw new Error('WORKSPACE_STATE_DIR_NOT_CONFIGURED');
  globalRuntime.__headendWorkspaceService ??= new SharedWorkspaceService();
  return globalRuntime.__headendWorkspaceService;
}
