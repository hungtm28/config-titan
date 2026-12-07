export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NEXT_PHASE !== 'phase-production-build') {
    const { driveSyncManager } = await import('./modules/live-event-topology/server/drive-sync-manager');
    driveSyncManager().start();
  }
}
