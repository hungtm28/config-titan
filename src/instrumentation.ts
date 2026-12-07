export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NEXT_PHASE !== 'phase-production-build') {
    const { driveSyncManager } = await import('./modules/live-event-topology/server/drive-sync-manager');
    const { monitoringRuntime } = await import('./modules/monitoring-core/server/runtime');
    driveSyncManager().start();
    await monitoringRuntime().startConfiguredPolling();
  }
}
