'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { DataFreshness, DeviceMonitoringState, DeviceObservation, MonitoringCapabilityGroup } from '../domain/models';

type CapabilityProjection = {
  freshness: DataFreshness;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  errorKind: string;
  consecutiveFailures: number;
  error: string | null;
  observedAt: string | null;
  observation?: DeviceObservation;
};

export type MonitoringProjection = Pick<DeviceMonitoringState, 'deviceId' | 'monitoringStatus' | 'reachability' | 'health' | 'workload' | 'freshness' | 'updatedAt'> & {
  capabilities: Partial<Record<MonitoringCapabilityGroup, CapabilityProjection>>;
};

type MonitoringResponse = {
  realPollingEnabled: boolean;
  running: boolean;
  startedAt: string | null;
  providerCount: number;
  taskCount: number;
  executableTaskCount: number;
  skippedTasks: Record<string, number>;
  taskDiagnostics: Array<{
    id: string;
    deviceId: string;
    providerId: string;
    capability: MonitoringCapabilityGroup;
    active: boolean;
    collectionMode: 'active' | 'idle' | 'unknown';
    nextRunAt: string;
    backoffActive: boolean;
    requestCount: number;
    skippedCount: number;
    lastLatencyMs: number | null;
    collectionDurationMs: number | null;
    scheduleDelayMs: number;
    coalescedCycleCount: number;
    effectiveIntervalMs: number | null;
  }>;
  schedulerDiagnostics: null | {
    concurrency: number;
    maximumActive: number;
    averageQueueDepth: number;
    averageWorkerUtilization: number;
    dispatchNoopCount: number;
    deadlineMissCount: number;
    identityProgress: { total: number; completed: number; pending: number };
    effectiveIntervals: Partial<Record<MonitoringCapabilityGroup, { p50: number | null; p95: number | null; p99: number | null }>>;
  };
  httpDiagnostics: null | {
    limit: number;
    active: number;
    peak: number;
    queued: number;
    completed: number;
    lastActiveAt: string | null;
    requestCount: number;
    requestRatePerMinute: number;
    averageSemaphoreWaitMs: number;
    averageUtilization: number;
    averageEndpointLatencyMs: number | null;
  };
  processDiagnostics: null | { cpuUserMicros: number; cpuSystemMicros: number; rssBytes: number };
  fleet: Array<{
    site: 'HN' | 'HCM';
    total: number;
    approved: number;
    enabled: number;
    monitored: number;
    active: number;
    idle: number;
    workloadUnknown: number;
    reachable: number;
    unreachable: number;
    reachabilityUnknown: number;
    authFailures: number;
  }>;
  titanRegistration: null | {
    totals: { configured: number; approved: number; enabled: number; valid: number };
    rejected: Array<{ deviceId: string; reason: string }>;
  };
  policies: null | { continuous: number; eventDriven: number; notMonitored: number };
  state: MonitoringProjection[];
  refreshMs?: number;
};

type MonitoringClientStatus = 'loading' | 'ready' | 'stale' | 'unauthorized' | 'unavailable';

interface MonitoringClientValue {
  byDevice: ReadonlyMap<string, MonitoringProjection>;
  status: MonitoringClientStatus;
  engine: MonitoringResponse | undefined;
  lastUpdatedAt?: string;
  refresh: () => Promise<void>;
}

const MonitoringContext = createContext<MonitoringClientValue | null>(null);

export function MonitoringClientProvider({ children, intervalMs = 5_000 }: { children: React.ReactNode; intervalMs?: number }) {
  const [engine, setEngine] = useState<MonitoringResponse>();
  const [status, setStatus] = useState<MonitoringClientStatus>('loading');
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string>();
  const [configuredInterval, setConfiguredInterval] = useState(intervalMs);
  const inFlight = useRef<Promise<void> | undefined>(undefined);

  const refresh = useCallback(() => {
    if (inFlight.current) return inFlight.current;
    const request = (async () => {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 10_000);
      try {
        const response = await fetch('/api/topology/monitoring', { cache: 'no-store', signal: controller.signal });
        if (response.status === 401) {
          setStatus('unauthorized');
          return;
        }
        if (!response.ok) throw new Error(`MONITORING_${response.status}`);
        const result = await response.json() as MonitoringResponse;
        if (result.refreshMs) setConfiguredInterval(Math.max(result.refreshMs, 1_000));
        setEngine(result);
        setLastUpdatedAt(new Date().toISOString());
        setStatus('ready');
      } catch {
        setStatus((current) => current === 'ready' ? 'stale' : 'unavailable');
      } finally {
        window.clearTimeout(timeout);
      }
    })().finally(() => {
      inFlight.current = undefined;
    });
    inFlight.current = request;
    return request;
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), configuredInterval);
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [configuredInterval, refresh]);

  const byDevice = useMemo(
    () => new Map((engine?.state ?? []).map((item) => [item.deviceId, item])),
    [engine],
  );

  return <MonitoringContext.Provider value={{ byDevice, status, engine, lastUpdatedAt, refresh }}>{children}</MonitoringContext.Provider>;
}

export function useMonitoringClient() {
  const value = useContext(MonitoringContext);
  if (!value) throw new Error('useMonitoringClient must be used inside MonitoringClientProvider.');
  return value;
}

export function monitoringProjectionForNode(
  deviceId: string | undefined,
  byDevice: ReadonlyMap<string, MonitoringProjection>,
): MonitoringProjection | undefined {
  return deviceId ? byDevice.get(deviceId) : undefined;
}
