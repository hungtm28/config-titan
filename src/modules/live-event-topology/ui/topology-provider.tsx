'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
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
  events: Event[];
  setEvents: React.Dispatch<React.SetStateAction<Event[]>>;
  topologies: GeneratedTopology[];
  alarms: Alarm[];
  health: EventHealth[];
  scenario: SimulationScenario;
  setScenario: React.Dispatch<React.SetStateAction<SimulationScenario>>;
  selectedEventId: string;
  setSelectedEventId: React.Dispatch<React.SetStateAction<string>>;
  saveTopology: (topology: GeneratedTopology, delta: TopologyOverrideDelta) => void;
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

  const saveTopology = (topology: GeneratedTopology, delta: TopologyOverrideDelta) => {
    setSavedTopologies((current) => {
      const next = {
        ...current,
        [topology.eventId]: delta,
        ...(topology.eventIdentityKey ? { [`identity:${topology.eventIdentityKey}`]: delta } : {}),
      };
      window.localStorage.setItem('headend-studio:topology:overrides:v2', JSON.stringify(next));
      window.localStorage.removeItem('headend-studio:topology:saved-topologies:v1');
      return next;
    });
  };

  const updateLifecycle = (eventId: string, status: EventLifecycleOverride['status']) => {
    setLifecycleOverrides((current) => {
      const next = {
        ...current,
        [eventId]: {
          eventId,
          identityKey: events.find((event) => event.id === eventId)?.identityKey,
          status,
          updatedAt: new Date().toISOString(),
        },
      };
      window.localStorage.setItem(lifecycleKey, JSON.stringify(Object.values(next)));
      return next;
    });
  };
  const setEventEnded = (eventId: string, ended: boolean) =>
    updateLifecycle(eventId, ended ? 'ended' : 'active');
  const setEventDeleted = (eventId: string, deleted: boolean) =>
    updateLifecycle(eventId, deleted ? 'deleted' : 'active');

  return (
    <WorkspaceContext.Provider value={{ events, setEvents, topologies, alarms, health, scenario, setScenario, selectedEventId, setSelectedEventId, saveTopology, lifecycleOverrides, setEventEnded, setEventDeleted, monitoringDate, setMonitoringDate, operationalCutoff, setOperationalCutoff, autoSwitch, setAutoSwitch, pinnedId, setPinnedId, sourceStatus, setSourceStatus, sourceConfig, setSourceConfig }}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useTopologyWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error('useTopologyWorkspace must be used inside TopologyWorkspaceProvider.');
  return value;
}
