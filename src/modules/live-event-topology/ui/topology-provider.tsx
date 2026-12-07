'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { mockEvents } from '../adapters/mock-events';
import { evaluateAlarms } from '../application/evaluate-alarms';
import { generateTopology } from '../application/generate-topology';
import { mergeTopologyOverride, normalizeTopologyOverride } from '../application/topology-override';
import { migrateLifecycle } from '../application/lifecycle-migration';
import { visibleEventsForSite } from '../application/event-site';
import { monitoringDeviceIds } from '../application/monitoring-inventory';
import type { DeviceInventoryEntry } from '../../device-inventory/domain/models';
import type { Alarm, DeviceState, Event, GeneratedTopology, EventHealth, TopologyOverrideDelta } from '../domain/models';

export type SimulationScenario =
  | 'normal'
  | 'cpu-anomaly'
  | 'device-offline'
  | 'input-loss'
  | 'job-error'
  | 'nea-live-warning'
  | 'shared-device-failure'
  | 'recovery';

function scenarioStates(topologies: GeneratedTopology[], scenario: SimulationScenario, now: string): DeviceState[] {
  const deviceIds = monitoringDeviceIds(topologies);
  if (scenario === 'normal' || scenario === 'recovery') {
    return deviceIds.map((deviceId) => ({ deviceId, state: 'online', observedAt: now, providerId: 'simulation' }));
  }
  return deviceIds.map((deviceId, index) => ({
    deviceId,
    state:
      scenario === 'device-offline' && index === 0
        ? 'offline'
        : scenario !== 'input-loss' && index === 0
          ? 'warning'
          : 'online',
    observedAt: now,
    providerId: 'simulation',
    reason: scenario === 'shared-device-failure' ? 'Shared device failure simulation' : scenario,
  }));
}

interface WorkspaceValue {
  workspaceRevision: number;
  workspaceUpdatedAt?: string;
  workspaceSyncStatus: 'loading' | 'ready' | 'stale' | 'unavailable' | 'conflict';
  refreshWorkspace: () => Promise<void>;
  importLocalWorkspace: () => Promise<void>;
  events: Event[];
  setEvents: React.Dispatch<React.SetStateAction<Event[]>>;
  topologies: GeneratedTopology[];
  alarms: Alarm[];
  health: EventHealth[];
  scenario: SimulationScenario;
  setScenario: React.Dispatch<React.SetStateAction<SimulationScenario>>;
  selectedEventId: string;
  setSelectedEventId: React.Dispatch<React.SetStateAction<string>>;
  saveTopology: (topology: GeneratedTopology, delta: TopologyOverrideDelta) => Promise<boolean>;
  lifecycleOverrides: Record<string, EventLifecycleOverride>;
  setEventEnded: (eventId: string, ended: boolean) => void;
  setEventDeleted: (eventId: string, deleted: boolean) => void;
  monitoringDate: string;
  setMonitoringDate: React.Dispatch<React.SetStateAction<string>>;
  operationalCutoff: string;
  setOperationalCutoff: React.Dispatch<React.SetStateAction<string>>;
  autoSwitch: boolean;
  setAutoSwitch: React.Dispatch<React.SetStateAction<boolean>>;
  pinnedId?: string;
  setPinnedId: React.Dispatch<React.SetStateAction<string | undefined>>;
  sourceStatus: WorkspaceSourceStatus;
  setSourceStatus: React.Dispatch<React.SetStateAction<WorkspaceSourceStatus>>;
  sourceConfig: WorkspaceSourceConfig;
  setSourceConfig: React.Dispatch<React.SetStateAction<WorkspaceSourceConfig>>;
}

export type WorkspaceSourceStatus = {
  type: 'mock' | 'local-xlsx' | 'google-drive-xlsx';
  status: 'unknown' | 'connected' | 'stale' | 'error' | 'not-configured';
  lastSuccessfulSync?: string;
  lastAttempt?: string;
  eventCount: number;
  worksheetCount: number;
  sourceVersion?: string;
  nextSync?: string;
  error?: string;
  stale?: boolean;
};

export type WorkspaceSourceConfig = {
  type: 'local-xlsx' | 'google-drive-xlsx';
  fileUrl: string;
  fileId: string;
  month: string;
  year: string;
};

export type EventLifecycleOverride = {
  eventId: string;
  identityKey?: string;
  status: 'active' | 'ended' | 'deleted';
  updatedAt: string;
};

const WorkspaceContext = createContext<WorkspaceValue | null>(null);
const lifecycleKey = 'headend-studio:topology:event-lifecycle:v1';
type SharedWorkspaceState = {
  revision: number;
  updatedAt: string;
  lifecycle: EventLifecycleOverride[];
  tombstones: Array<{ eventId: string; identityKey: string | null }>;
  overrides: Array<{ eventId: string; identityKey: string; delta: TopologyOverrideDelta }>;
};

export function TopologyWorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [events, setEvents] = useState<Event[]>(mockEvents);
  const [selectedEventId, setSelectedEventId] = useState(mockEvents[0].id);
  const [monitoringDate, setMonitoringDate] = useState(mockEvents[0].checklistDate);
  const [operationalCutoff, setOperationalCutoff] = useState('05:00');
  const [autoSwitch, setAutoSwitch] = useState(false);
  const [pinnedId, setPinnedId] = useState<string>();
  const [sourceStatus, setSourceStatus] = useState<WorkspaceSourceStatus>({
    type: 'mock',
    status: 'unknown',
    eventCount: mockEvents.length,
    worksheetCount: 1,
  });
  const [sourceConfig, setSourceConfig] = useState<WorkspaceSourceConfig>({
    type: 'local-xlsx',
    fileUrl: '',
    fileId: '',
    month: '12',
    year: '2026',
  });
  const [scenario, setScenario] = useState<SimulationScenario>('normal');
  const [savedTopologies, setSavedTopologies] = useState<Record<string, TopologyOverrideDelta | GeneratedTopology>>({});
  const [lifecycleOverrides, setLifecycleOverrides] = useState<Record<string, EventLifecycleOverride>>({});
  const [inventory, setInventory] = useState<DeviceInventoryEntry[]>([]);
  const [workspaceRevision, setWorkspaceRevision] = useState(0);
  const [workspaceUpdatedAt, setWorkspaceUpdatedAt] = useState<string>();
  const [workspaceSyncStatus, setWorkspaceSyncStatus] = useState<'loading' | 'ready' | 'stale' | 'unavailable' | 'conflict'>('loading');
  const [workspaceRefreshMs, setWorkspaceRefreshMs] = useState(5_000);
  const workspaceRevisionRef = useRef(0);
  const generatedTopologies = useMemo(
    () => visibleEventsForSite(events).map((event) => {
      const topology = generateTopology(event, new Date(0).toISOString(), inventory);
      return lifecycleOverrides[event.id]?.status === 'ended'
        ? {
            ...topology,
            nodes: topology.nodes.map((node) => ({ ...node, state: 'offline' as const })),
            edges: topology.edges.map((edge) => ({ ...edge, state: 'offline' as const })),
          }
        : topology;
    }),
    [events, inventory, lifecycleOverrides],
  );
  const topologies = useMemo(
    () => generatedTopologies.map((topology) => {
      const saved = savedTopologies[topology.eventId];
      const savedByIdentity = savedTopologies[`identity:${topology.eventIdentityKey}`];
      const override = saved ?? savedByIdentity;
      if (!override) return topology;
      const merged = mergeTopologyOverride(topology, override);
      const ended = lifecycleOverrides[topology.eventId]?.status === 'ended';
      return ended
        ? {
            ...merged,
            nodes: merged.nodes.map((node) => ({ ...node, state: 'offline' as const })),
            edges: merged.edges.map((edge) => ({ ...edge, state: 'offline' as const })),
          }
        : merged;
    }),
    [generatedTopologies, savedTopologies, lifecycleOverrides],
  );
  const { alarms, health } = useMemo(() => {
    const now = new Date().toISOString();
    const monitored = topologies.filter((topology) =>
      lifecycleOverrides[topology.eventId]?.status !== 'ended'
      && lifecycleOverrides[topology.eventId]?.status !== 'deleted'
      && visibleEventsForSite(events).some((event) => event.id === topology.eventId && event.checklistDate === monitoringDate),
    );
    return evaluateAlarms(monitored, scenarioStates(monitored, scenario, now), [], now);
  }, [events, monitoringDate, topologies, scenario, lifecycleOverrides]);

  useEffect(() => {
    let active = true;
    void fetch('/api/topology/inventory')
      .then((response) => response.ok ? response.json() as Promise<{ configured: boolean; devices?: DeviceInventoryEntry[] }> : undefined)
      .then((result) => {
        if (active && result?.configured) setInventory(result.devices ?? []);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const applySharedWorkspace = useCallback((state: SharedWorkspaceState) => {
    if (state.revision < workspaceRevisionRef.current) return false;
    workspaceRevisionRef.current = state.revision;
    setWorkspaceRevision(state.revision);
    setWorkspaceUpdatedAt(state.updatedAt);
    setLifecycleOverrides(Object.fromEntries(state.lifecycle.map((item) => [item.eventId, item])));
    setSavedTopologies(Object.fromEntries(state.overrides.flatMap((item) => [
      [item.eventId, item.delta],
      [`identity:${item.identityKey}`, item.delta],
    ])));
    setWorkspaceSyncStatus('ready');
    return true;
  }, []);

  const refreshWorkspace = useCallback(async () => {
    try {
      const response = await fetch('/api/topology/workspace', { cache: 'no-store' });
      if (!response.ok) throw new Error(`WORKSPACE_${response.status}`);
      const result = await response.json() as { state: SharedWorkspaceState; refreshMs?: number };
      if (result.refreshMs) setWorkspaceRefreshMs(result.refreshMs);
      applySharedWorkspace(result.state);
    } catch {
      setWorkspaceSyncStatus((current) => current === 'ready' ? 'stale' : 'unavailable');
    }
  }, [applySharedWorkspace]);

  useEffect(() => {
    void refreshWorkspace();
    const timer = window.setInterval(() => void refreshWorkspace(), workspaceRefreshMs);
    const onFocus = () => void refreshWorkspace();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [refreshWorkspace, workspaceRefreshMs]);

  useEffect(() => {
    const stored = window.localStorage.getItem('headend-studio:topology:overrides:v2')
      ?? window.localStorage.getItem('headend-studio:topology:saved-topologies:v1');
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored) as Record<string, TopologyOverrideDelta | GeneratedTopology>;
      const layoutStored = window.localStorage.getItem('headend-studio:topology:layouts:v1');
      if (layoutStored) {
        const layouts = JSON.parse(layoutStored) as Record<string, { positions?: Record<string, { x: number; y: number }> }>;
        for (const topology of Object.values(parsed)) {
          if ('nodes' in topology && layouts[topology.eventId]?.positions) {
            topology.nodes = topology.nodes.map((node) => ({
              ...node,
              position: layouts[topology.eventId].positions?.[node.id],
            }));
          }
        }
      }
      setSavedTopologies(parsed);
      window.localStorage.removeItem('headend-studio:topology:saved-topologies:v1');
      window.localStorage.removeItem('headend-studio:topology:layouts:v1');
    } catch {
      window.localStorage.removeItem('headend-studio:topology:overrides:v2');
      window.localStorage.removeItem('headend-studio:topology:saved-topologies:v1');
    }
  }, []);

  useEffect(() => {
    if (!generatedTopologies.some((topology) => savedTopologies[topology.eventId] && !('nodePositions' in savedTopologies[topology.eventId]))) return;
    const migrated = { ...savedTopologies };
    for (const topology of generatedTopologies) {
      const saved = savedTopologies[topology.eventId] ?? savedTopologies[`identity:${topology.eventIdentityKey}`];
      if (!saved || 'nodePositions' in saved) continue;
      const delta = normalizeTopologyOverride(topology, saved);
      migrated[topology.eventId] = delta;
      if (topology.eventIdentityKey) migrated[`identity:${topology.eventIdentityKey}`] = delta;
    }
    setSavedTopologies(migrated);
    window.localStorage.setItem('headend-studio:topology:overrides:v2', JSON.stringify(migrated));
  }, [generatedTopologies, savedTopologies]);

  useEffect(() => {
    const migrated = migrateLifecycle(Object.values(lifecycleOverrides), events);
    if (JSON.stringify(migrated) !== JSON.stringify(lifecycleOverrides)) {
      setLifecycleOverrides(migrated);
      window.localStorage.setItem(lifecycleKey, JSON.stringify(Object.values(migrated)));
    }
  }, [events, lifecycleOverrides]);

  useEffect(() => {
    const stored = window.localStorage.getItem(lifecycleKey);
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored) as EventLifecycleOverride[];
      if (Array.isArray(parsed)) {
        setLifecycleOverrides(Object.fromEntries(parsed.map((item) => [item.eventId, item])));
      }
    } catch {
      window.localStorage.removeItem(lifecycleKey);
    }
  }, []);

  const saveTopology = async (topology: GeneratedTopology, delta: TopologyOverrideDelta) => {
    const expectedRevision = workspaceRevisionRef.current;
    const response = await fetch('/api/topology/workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        expectedRevision,
        mutation: { type: 'override', eventId: topology.eventId, identityKey: topology.eventIdentityKey ?? '', delta },
      }),
    }).catch(() => undefined);
    if (!response) {
      setWorkspaceSyncStatus('stale');
      return false;
    }
    const result = await response.json() as { state: SharedWorkspaceState; code?: string };
    if (response.status === 409) {
      setWorkspaceSyncStatus('conflict');
      if (result.state) applySharedWorkspace(result.state);
      return false;
    }
    if (!response.ok || !result.state) {
      setWorkspaceSyncStatus('unavailable');
      return false;
    }
    applySharedWorkspace(result.state);
    return true;
  };

  const updateLifecycle = (eventId: string, status: EventLifecycleOverride['status']) => {
    void fetch('/api/topology/workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        expectedRevision: workspaceRevision,
        mutation: {
          type: 'lifecycle',
          eventId,
          identityKey: events.find((event) => event.id === eventId)?.identityKey,
          checklistDate: events.find((event) => event.id === eventId)?.checklistDate,
          status,
        },
      }),
    }).then(async (response) => {
      const result = await response.json() as { state: SharedWorkspaceState };
      if (response.status === 409) {
        setWorkspaceSyncStatus('conflict');
        applySharedWorkspace(result.state);
        return;
      }
      if (!response.ok) throw new Error('WORKSPACE_LIFECYCLE_FAILED');
      applySharedWorkspace(result.state);
    }).catch(() => setWorkspaceSyncStatus('stale'));
  };
  const setEventEnded = (eventId: string, ended: boolean) =>
    updateLifecycle(eventId, ended ? 'ended' : 'active');
  const setEventDeleted = (eventId: string, deleted: boolean) =>
    updateLifecycle(eventId, deleted ? 'deleted' : 'active');
  const importLocalWorkspace = async () => {
    if (!window.confirm('Import lifecycle state from this browser into the server? Existing server entries are retained.')) return;
    const storedLifecycle = window.localStorage.getItem(lifecycleKey);
    const storedOverrides = window.localStorage.getItem('headend-studio:topology:overrides:v2');
    const response = await fetch('/api/topology/workspace/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        expectedRevision: workspaceRevision,
        lifecycle: storedLifecycle ? JSON.parse(storedLifecycle) : [],
        overrides: storedOverrides ? JSON.parse(storedOverrides) : {},
      }),
    });
    const result = await response.json() as { state: SharedWorkspaceState };
    if (!response.ok) {
      setWorkspaceSyncStatus(response.status === 409 ? 'conflict' : 'unavailable');
      if (result.state) applySharedWorkspace(result.state);
      return;
    }
    applySharedWorkspace(result.state);
  };

  return (
    <WorkspaceContext.Provider value={{ workspaceRevision, workspaceUpdatedAt, workspaceSyncStatus, refreshWorkspace, importLocalWorkspace, events, setEvents, topologies, alarms, health, scenario, setScenario, selectedEventId, setSelectedEventId, saveTopology, lifecycleOverrides, setEventEnded, setEventDeleted, monitoringDate, setMonitoringDate, operationalCutoff, setOperationalCutoff, autoSwitch, setAutoSwitch, pinnedId, setPinnedId, sourceStatus, setSourceStatus, sourceConfig, setSourceConfig }}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useTopologyWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error('useTopologyWorkspace must be used inside TopologyWorkspaceProvider.');
  return value;
}
