export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NEXT_PHASE !== 'phase-production-build') {
    const { driveSyncManager } = await import('./modules/live-event-topology/server/drive-sync-manager');
    const { monitoringRuntime } = await import('./modules/monitoring-core/server/runtime');
    driveSyncManager().start();
    try {
      await monitoringRuntime().startConfiguredPolling();
    } catch (error) {
      if (!(error instanceof Error) || !error.message.startsWith('MONITORING_REAL_PROVIDER_NOT_CONFIGURED:')) throw error;
      console.error('Monitoring startup disabled by validated configuration.', error.message);
    }
  }
}
