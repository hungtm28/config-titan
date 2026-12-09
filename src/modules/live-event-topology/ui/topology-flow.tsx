'use client';

import '@xyflow/react/dist/style.css';
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  type Edge,
  type Node,
  type NodeProps,
  type OnConnect,
  type OnEdgesChange,
  type OnNodesChange,
} from '@xyflow/react';
import { useEffect, useMemo } from 'react';
import { useNodesInitialized, useReactFlow } from '@xyflow/react';
import type { GeneratedTopology, TopologyNode } from '../domain/models';
import type { MonitoringProjection } from '../../monitoring-core/ui/monitoring-provider';
import { nodeMonitoringVisual } from '../application/node-monitoring-state';

export type DeviceNodeData = {
  topologyNode: TopologyNode;
  monitoring?: MonitoringProjection;
};

function DeviceNode({ data, selected }: NodeProps<Node<DeviceNodeData>>) {
  const node = data.topologyNode;
  const monitoring = data.monitoring;
  const visual = nodeMonitoringVisual(node, monitoring);
  const runningJobs = monitoring?.capabilities.jobs?.observation?.metrics?.workload?.runningJobCount;
  const totalJobs = monitoring?.capabilities.jobs?.observation?.metrics?.workload?.totalJobCount;
  const alarms = monitoring?.capabilities.alarms?.observation?.alarms ?? [];
  const warningCount = alarms.filter((alarm) => alarm.severity === 'warning').length;
  const criticalCount = alarms.filter((alarm) => alarm.severity === 'critical').length;

  return (
    <div
      className={`w-52 rounded-lg border-2 px-4 py-3 bg-card shadow-lg ${visual.className} ${selected ? 'ring-2 ring-primary' : ''}`}
      style={{ width: 208, ...('style' in visual ? visual.style : {}) }}
    >
      <Handle type="target" position={Position.Left} className="!bg-primary" />
      <div className="flex items-center justify-between gap-2">
        <span className="rounded bg-secondary px-1.5 py-0.5 text-[9px] uppercase tracking-wide">
          {node.branch}
        </span>
        <span className={`h-2.5 w-2.5 rounded-full ${visual.dotClassName}`} title={visual.label} />
      </div>
      <p className="mt-2 truncate text-sm font-semibold" title={node.label}>{node.label}</p>
      <p className="mt-1 text-xs capitalize text-muted-foreground">
        {node.kind === 'signal-source' ? 'IP Signal Source' : node.role}
      </p>
      {node.managementIp && <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground" title={node.managementIp}>{node.managementIp}</p>}
      {node.channelNames?.length ? <p className="mt-1 truncate text-[10px]" title={node.channelNames.join(', ')}>{node.channelNames.join(', ')}</p> : null}
      {node.outputReferences?.length ? <p className="mt-1 flex flex-wrap gap-1">{node.outputReferences.map((output) => <span key={`${output.reference}:${output.vlan ?? ''}`} className="rounded bg-secondary px-1 py-0.5 text-[8px]">{output.reference}{output.vlan ? ` · VLAN ${output.vlan}` : ''}</span>)}</p> : null}
      {node.kind === 'device' && node.role === 'transcoder' && node.jobIds && node.jobIds.length > 0 && (
        <p className="mt-1 truncate text-[10px] text-muted-foreground">Event allocation: {node.jobIds.length} Job · {node.jobIds[0]}</p>
      )}
      {node.role === 'origin' && node.jobIds && node.jobIds.length > 1 && (
        <p className="mt-1 text-[10px] text-muted-foreground">{node.jobIds.length} Channel</p>
      )}
      {node.kind === 'signal-source' && (
        <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground">
          {[node.protocol?.toUpperCase(), node.vlan ? `VLAN ${node.vlan}` : '', node.port ? `:${node.port}` : ''].filter(Boolean).join(' · ') || 'Signal Unknown'}
        </p>
      )}
      {node.kind === 'device' && monitoring && (
        <div className="mt-2 flex flex-wrap gap-1 text-[9px]">
          <span className="rounded bg-secondary px-1.5 py-0.5">Device Jobs {runningJobs ?? '—'}/{totalJobs ?? '—'}</span>
          <span className="rounded bg-secondary px-1.5 py-0.5">⚠ {warningCount} · Crit {criticalCount}</span>
        </div>
      )}
      {node.state === 'offline' && <p className="mt-1 text-[10px] font-semibold uppercase text-muted-foreground">OFF theo Event</p>}
      {node.kind === 'device' && !['physical-only', 'logical-signal', 'logical-group'].includes(node.resolutionStatus ?? '') && (
        <p className="mt-1 truncate text-[9px] text-muted-foreground">
          {visual.label}
        </p>
      )}
      {node.placeholder && <p className="mt-1 text-[10px] text-amber-500">Thông tin chưa xác định</p>}
      <Handle type="source" position={Position.Right} className="!bg-primary" />
    </div>
  );
}

const roleOrder = [
  'signal-source',
  'contribution',
  'decoder',
  'processor',
  'encoder',
  'transcoder',
  'origin',
  'distribution',
  'unknown',
];

export function topologyToFlow(
  topology: GeneratedTopology,
  overrides: Record<string, { x: number; y: number }> = {},
  monitoringByDevice: ReadonlyMap<string, MonitoringProjection> = new Map(),
) {
  const counts = new Map<string, number>();
  const presentRoles = roleOrder.filter((role) => topology.nodes.some((node) => node.role === role));
  const nodes: Node<DeviceNodeData>[] = topology.nodes.map((node) => {
    const column = Math.max(presentRoles.indexOf(node.role), 0);
    const row = counts.get(node.role) ?? 0;
    counts.set(node.role, row + 1);
    return {
      id: node.id,
      type: 'device',
      position: overrides[node.id] ?? node.position ?? { x: column * 245, y: row * 115 + (node.branch === 'backup' ? 30 : 0) },
      data: { topologyNode: node, monitoring: node.deviceId ? monitoringByDevice.get(node.deviceId) : undefined },
    };
  });
  const edges: Edge[] = topology.edges.map((edge) => ({
    id: edge.id,
    source: edge.from,
    target: edge.to,
    animated: false,
    style: { stroke: 'hsl(var(--muted-foreground))', strokeWidth: 1.5 },
    type: 'smoothstep',
  }));
  return { nodes, edges };
}

export function TopologyFlow({
  topology,
  editable = false,
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onNodeClick,
  onEdgeClick,
  positions,
  monitoringByDevice,
}: {
  topology?: GeneratedTopology;
  editable?: boolean;
  nodes?: Node<DeviceNodeData>[];
  edges?: Edge[];
  onNodesChange?: OnNodesChange<Node<DeviceNodeData>>;
  onEdgesChange?: OnEdgesChange<Edge>;
  onConnect?: OnConnect;
  onNodeClick?: React.ComponentProps<typeof ReactFlow<Node<DeviceNodeData>, Edge>>['onNodeClick'];
  onEdgeClick?: React.ComponentProps<typeof ReactFlow<Node<DeviceNodeData>, Edge>>['onEdgeClick'];
  positions?: Record<string, { x: number; y: number }>;
  monitoringByDevice?: ReadonlyMap<string, MonitoringProjection>;
}) {
  const flow = useMemo(
    () => topology ? topologyToFlow(topology, positions, monitoringByDevice) : { nodes: nodes ?? [], edges: edges ?? [] },
    [topology, positions, monitoringByDevice, nodes, edges],
  );
  return <ReactFlowProvider><TopologyCanvas
    flow={flow}
    editable={editable}
    onNodesChange={onNodesChange}
    onEdgesChange={onEdgesChange}
    onConnect={onConnect}
    onNodeClick={onNodeClick}
    onEdgeClick={onEdgeClick}
  /></ReactFlowProvider>;
}

function TopologyCanvas({
  flow,
  editable,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onNodeClick,
  onEdgeClick,
}: {
  flow: { nodes: Node<DeviceNodeData>[]; edges: Edge[] };
  editable: boolean;
  onNodesChange?: OnNodesChange<Node<DeviceNodeData>>;
  onEdgesChange?: OnEdgesChange<Edge>;
  onConnect?: OnConnect;
  onNodeClick?: React.ComponentProps<typeof ReactFlow<Node<DeviceNodeData>, Edge>>['onNodeClick'];
  onEdgeClick?: React.ComponentProps<typeof ReactFlow<Node<DeviceNodeData>, Edge>>['onEdgeClick'];
}) {
  const { fitView } = useReactFlow();
  const nodeTypes = useMemo(() => ({ device: DeviceNode }), []);
  const initialized = useNodesInitialized({ includeHiddenNodes: true });
  useEffect(() => {
    if (!initialized || flow.nodes.length === 0) return;
    const timer = window.setTimeout(() => fitView({ padding: 0.2, minZoom: 0.65, maxZoom: 1.2, duration: 250 }), 20);
    return () => window.clearTimeout(timer);
  }, [fitView, flow.nodes, initialized]);
  useEffect(() => {
    const refit = () => {
      if (document.visibilityState !== 'visible' || flow.nodes.length === 0) return;
      window.requestAnimationFrame(() => {
        void fitView({ padding: 0.2, minZoom: 0.65, maxZoom: 1.2, duration: 0 });
      });
    };
    document.addEventListener('visibilitychange', refit);
    window.addEventListener('resize', refit);
    return () => {
      document.removeEventListener('visibilitychange', refit);
      window.removeEventListener('resize', refit);
    };
  }, [fitView, flow.nodes.length]);

  if (flow.nodes.length === 0) {
    return <div className="flex h-[520px] w-full items-center justify-center rounded-lg border bg-background/60 p-6 text-center"><p className="max-w-md text-sm text-muted-foreground">Không có Device Allocation đủ căn cứ để tạo topology cho Event này. Mở “Kiểm tra dữ liệu Checklist” để xem block và warning của parser.</p></div>;
  }

  return (
    <div
      className="relative w-full min-w-0 overflow-hidden rounded-lg border bg-background/60"
      style={{ height: 'min(62vh, 620px)', minHeight: 420 }}
    >
      <ReactFlow
        nodes={flow.nodes}
        edges={flow.edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeClick={onNodeClick}
        onEdgeClick={onEdgeClick}
        nodesDraggable={editable}
        nodesConnectable={editable}
        elementsSelectable
        fitView
        fitViewOptions={{ padding: 0.16, minZoom: 0.62, maxZoom: 1.05 }}
        minZoom={0.55}
        maxZoom={1.8}
      >
        <div className="absolute bottom-3 left-16 z-10 flex items-center gap-2 rounded border bg-card/90 px-2 py-1 text-[10px] text-muted-foreground shadow-sm">
          <span><i className="mr-1 inline-block size-2 rounded-full bg-red-500" />Critical</span>
          <span><i className="mr-1 inline-block size-2 rounded-full bg-amber-500" />Warning</span>
          <span><i className="mr-1 inline-block size-2 rounded-full bg-emerald-500" />Active</span>
          <span><i className="mr-1 inline-block size-2 rounded-full bg-slate-400" />Idle / Unknown</span>
          <span className="border-l border-dashed pl-2">Dashed = Stale</span>
        </div>
        <Background gap={18} size={1} />
        <Controls />
        <MiniMap pannable zoomable className="!bg-card" />
      </ReactFlow>
    </div>
  );
}
