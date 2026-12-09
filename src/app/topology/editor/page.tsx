'use client';

import { addEdge, type Edge, type Node } from '@xyflow/react';
import { Copy, Plus, Redo2, RotateCcw, Save, Shapes, Trash2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TopologyFlow, topologyToFlow, type DeviceNodeData } from '@/modules/live-event-topology/ui/topology-flow';
import { useTopologyWorkspace } from '@/modules/live-event-topology/ui/topology-provider';
import { visibleEventsForSite } from '@/modules/live-event-topology/application/event-site';
import type { DeviceRole, GeneratedTopology, TopologyOverrideDelta } from '@/modules/live-event-topology/domain/models';
import { TopologyBackButton } from '@/modules/live-event-topology/ui/topology-navigation';
import { shouldReplaceEditorDraft } from '@/modules/live-event-topology/application/editor-sync';

type LayoutSnapshot = {
  positions: Record<string, { x: number; y: number }>;
  manualNodes: Node<DeviceNodeData>[];
  edges: Edge[];
};
const layoutKey = 'headend-studio:topology:layouts:v1';
const templateKey = 'headend-studio:topology:templates:v1';
const draftPrefix = 'headend-studio:topology:draft:v1:';

export default function TopologyEditorPage() {
  const { events, topologies, selectedEventId, setSelectedEventId, saveTopology } = useTopologyWorkspace();
  const visibleEvents = visibleEventsForSite(events);
  const generated = topologies.find((item) => item.eventId === selectedEventId) ?? topologies[0];
  const initial = useMemo(() => topologyToFlow(generated), [generated]);
  const [nodes, setNodes] = useState<Node<DeviceNodeData>[]>(initial.nodes);
  const [edges, setEdges] = useState<Edge[]>(initial.edges);
  const [selectedId, setSelectedId] = useState<string>();
  const [deviceName, setDeviceName] = useState('');
  const [deviceRole, setDeviceRole] = useState('processor');
  const [edgeProtocol, setEdgeProtocol] = useState('UDP');
  const [history, setHistory] = useState<Array<{ nodes: Node<DeviceNodeData>[]; edges: Edge[] }>>([]);
  const [redoStack, setRedoStack] = useState<Array<{ nodes: Node<DeviceNodeData>[]; edges: Edge[] }>>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const persistDraft = useCallback((nextNodes: Node<DeviceNodeData>[], nextEdges: Edge[]) => {
    if (!generated) return;
    window.localStorage.setItem(`${draftPrefix}${selectedEventId}`, JSON.stringify({
      baseRevision: generated.revision,
      nodes: nextNodes,
      edges: nextEdges,
    }));
  }, [generated, selectedEventId]);

  useEffect(() => {
    if (!generated) return;
    const stored = window.localStorage.getItem(`${draftPrefix}${selectedEventId}`);
    if (!stored) return;
    try {
      const draft = JSON.parse(stored) as { baseRevision: string; nodes: Node<DeviceNodeData>[]; edges: Edge[] };
      if (draft.baseRevision !== generated.revision) {
        window.localStorage.removeItem(`${draftPrefix}${selectedEventId}`);
        return;
      }
      setNodes(draft.nodes);
      setEdges(draft.edges);
      setDirty(true);
    } catch {
      window.localStorage.removeItem(`${draftPrefix}${selectedEventId}`);
    }
  }, [generated, selectedEventId]);

  useEffect(() => {
    if (!dirty || !generated) return;
    window.localStorage.setItem(`${draftPrefix}${selectedEventId}`, JSON.stringify({
      baseRevision: generated.revision,
      nodes,
      edges,
    }));
  }, [dirty, edges, generated, nodes, selectedEventId]);

  useEffect(() => () => {
    if (!dirty || !generated) return;
    window.localStorage.setItem(`${draftPrefix}${selectedEventId}`, JSON.stringify({
      baseRevision: generated.revision,
      nodes,
      edges,
    }));
  }, [dirty, edges, generated, nodes, selectedEventId]);

  useEffect(() => {
    if (!shouldReplaceEditorDraft(dirty, saving)) return;
    const storedDraft = window.localStorage.getItem(`${draftPrefix}${selectedEventId}`);
    if (storedDraft) return;
    const next = topologyToFlow(generated);
    setNodes(next.nodes);
    setEdges(next.edges);
  }, [dirty, generated, saving, selectedEventId]);

  const checkpoint = useCallback(() => {
    setDirty(true);
    setHistory((items) => [...items.slice(-29), structuredClone({ nodes, edges })]);
    setRedoStack([]);
  }, [nodes, edges]);

  const addNode = () => {
    checkpoint();
    const id = `manual-${Date.now()}`;
    const nextNodes: Node<DeviceNodeData>[] = [...nodes, {
      id,
      type: 'device',
      position: { x: 320, y: 160 },
      data: {
        topologyNode: {
          id,
          eventId: selectedEventId,
          semanticKey: deviceRole,
          role: deviceRole as DeviceRole,
          kind: 'device' as const,
          label: deviceName.trim() || 'Custom Device',
          branch: 'unknown',
          origin: 'manual' as const,
          evidence: 'manual-editor',
          connectionConfidence: 'unknown',
          verificationState: 'unverified',
          stateSource: 'none',
          state: 'unknown',
          placeholder: false,
        },
      },
    }];
    setNodes(nextNodes);
    persistDraft(nextNodes, edges);
  };

  const duplicateNode = () => {
    const source = nodes.find((node) => node.id === selectedId);
    if (!source) return;
    checkpoint();
    const id = `manual-${Date.now()}`;
    const nextNodes = [...nodes, {
      ...structuredClone(source),
      id,
      position: { x: source.position.x + 80, y: source.position.y + 60 },
      data: { topologyNode: { ...source.data.topologyNode, id } },
    }];
    setNodes(nextNodes);
    persistDraft(nextNodes, edges);
  };

  const removeSelected = () => {
    if (!selectedId) return;
    checkpoint();
    const nextNodes = nodes.filter((node) => node.id !== selectedId);
    const nextEdges = edges.filter((edge) => edge.id !== selectedId && edge.source !== selectedId && edge.target !== selectedId);
    setNodes(nextNodes);
    setEdges(nextEdges);
    persistDraft(nextNodes, nextEdges);
    setSelectedId(undefined);
  };

  const editSelectedNode = () => {
    if (!selectedId) return;
    checkpoint();
    const nextNodes: Node<DeviceNodeData>[] = nodes.map((node) => node.id === selectedId ? {
      ...node,
      data: {
        topologyNode: {
          ...node.data.topologyNode,
          label: deviceName.trim() || node.data.topologyNode.label,
          role: deviceRole as DeviceRole,
          origin: 'manual' as const,
        },
      },
    } : node);
    setNodes(nextNodes);
    persistDraft(nextNodes, edges);
  };

  const editSelectedEdge = () => {
    if (!selectedId) return;
    checkpoint();
    const nextEdges = edges.map((edge) => edge.id === selectedId ? {
      ...edge,
      label: edgeProtocol,
      data: { ...(edge.data ?? {}), protocol: edgeProtocol },
    } : edge);
    setEdges(nextEdges);
    persistDraft(nodes, nextEdges);
  };

  const save = async () => {
    setSaving(true);
    setSaveError(undefined);
    const positions = Object.fromEntries(nodes.map((node) => [node.id, node.position]));
    const currentGeneratedEdgeIds = new Set(generated.edges.map((edge) => edge.id));
    const saved: GeneratedTopology = {
      ...generated,
      revision: `${generated.revision}:manual`,
      nodes: nodes.map((node) => node.data.topologyNode).filter((node) => node.id.startsWith('manual-')),
      edges: edges.filter((edge) => !currentGeneratedEdgeIds.has(edge.id) || generated.nodes.some((node) => node.id === edge.source && node.id === edge.target)).map((edge) => ({
        id: edge.id,
        eventId: selectedEventId,
        semanticKey: edge.id,
        from: edge.source,
        to: edge.target,
        origin: 'manual',
        evidence: 'manual-editor',
        connectionConfidence: 'unknown',
        verificationState: 'unverified',
        stateSource: 'none',
        state: 'unknown',
        placeholder: false,
      })),
      warnings: generated.warnings,
    };
    const delta: TopologyOverrideDelta = {
      eventIdentityKey: generated.eventIdentityKey ?? '',
      baseRevision: generated.revision,
      nodePositions: positions,
      hiddenNodeIds: generated.nodes.filter((node) => !nodes.some((candidate) => candidate.id === node.id)).map((node) => node.id),
      manualNodes: saved.nodes,
      manualEdges: saved.edges,
      removedEdgeIds: generated.edges.filter((edge) => !edges.some((candidate) => candidate.id === edge.id)).map((edge) => edge.id),
      updatedAt: new Date().toISOString(),
    };
    const persisted = await saveTopology(saved, delta);
    if (persisted) {
      window.localStorage.removeItem(layoutKey);
      window.localStorage.removeItem(`${draftPrefix}${selectedEventId}`);
      setDirty(false);
    } else {
      setSaveError('Không lưu được topology. Draft vẫn được giữ để retry hoặc reload canonical state sau conflict.');
    }
    setSaving(false);
  };

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const undo = () => {
    const previous = history.at(-1);
    if (!previous) return;
    setRedoStack((items) => [...items, structuredClone({ nodes, edges })]);
    setNodes(previous.nodes);
    setEdges(previous.edges);
    setHistory((items) => items.slice(0, -1));
  };

  const saveTemplate = () => {
    const stored = window.localStorage.getItem(templateKey);
    const templates = stored ? JSON.parse(stored) as unknown[] : [];
    templates.push({
      id: `template-${Date.now()}`,
      name: `${events.find((event) => event.id === selectedEventId)?.eventType ?? 'Custom'} template`,
      nodes: nodes.map((node) => ({ role: node.data.topologyNode.role, branch: node.data.topologyNode.branch, position: node.position })),
      edges: edges.map((edge) => ({ source: edge.source, target: edge.target, protocol: String(edge.label ?? 'Custom') })),
    });
    window.localStorage.setItem(templateKey, JSON.stringify(templates));
  };

  const redo = () => {
    const next = redoStack.at(-1);
    if (!next) return;
    setHistory((items) => [...items, structuredClone({ nodes, edges })]);
    setNodes(next.nodes);
    setEdges(next.edges);
    setRedoStack((items) => items.slice(0, -1));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 border-b pb-3">
        <TopologyBackButton confirmLeave={() => !dirty || window.confirm('Editor có thay đổi chưa lưu. Rời khỏi mà không lưu?')} />
        <div>
          <p className="text-xs text-muted-foreground">Live Event Topology / Edit Mode</p>
          <h1 className="text-lg font-semibold">Topology Editor</h1>
        </div>
        <Select value={selectedEventId} onValueChange={setSelectedEventId}>
          <SelectTrigger className="ml-auto w-64"><SelectValue /></SelectTrigger>
          <SelectContent>{visibleEvents.map((event) => <SelectItem key={event.id} value={event.id}>{event.title}</SelectItem>)}</SelectContent>
        </Select>
        <Button size="sm" variant="outline" onClick={undo} disabled={!history.length}><Undo2 className="mr-2 size-4" />Undo</Button>
        <Button size="sm" variant="outline" onClick={redo} disabled={!redoStack.length}><Redo2 className="mr-2 size-4" />Redo</Button>
        <Button size="sm" onClick={() => void save()} disabled={saving}><Save className="mr-2 size-4" />{saving ? 'Đang lưu…' : 'Lưu topology'}</Button>
      </div>
      {saveError && <p className="rounded border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">{saveError}</p>}
      <div className="grid gap-3 xl:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="space-y-3 rounded-lg border bg-card/50 p-3">
          <p className="text-sm font-semibold">Node</p>
          <Input value={deviceName} onChange={(event) => setDeviceName(event.target.value)} placeholder="Tên thiết bị" />
          <Select value={deviceRole} onValueChange={setDeviceRole}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {['contribution', 'decoder', 'processor', 'encoder', 'transcoder', 'origin', 'distribution', 'unknown'].map((role) => <SelectItem key={role} value={role}>{role}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button className="w-full" onClick={addNode}><Plus className="mr-2 size-4" />Thêm node</Button>
          <Button className="w-full" variant="outline" onClick={editSelectedNode} disabled={!selectedId}><Save className="mr-2 size-4" />Sửa node đã chọn</Button>
          <Button className="w-full" variant="outline" onClick={duplicateNode} disabled={!selectedId}><Copy className="mr-2 size-4" />Nhân bản</Button>
          <Button className="w-full" variant="outline" onClick={removeSelected} disabled={!selectedId}><Trash2 className="mr-2 size-4" />Xóa lựa chọn</Button>
          <div className="border-t pt-3">
            <p className="mb-2 text-sm font-semibold">Edge mặc định</p>
            <Select value={edgeProtocol} onValueChange={setEdgeProtocol}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{['UDP', 'SRT', 'RTP', 'SDI', 'HLS', 'DASH', 'Custom'].map((protocol) => <SelectItem key={protocol} value={protocol}>{protocol}</SelectItem>)}</SelectContent>
            </Select>
            <Button className="mt-2 w-full" variant="outline" onClick={editSelectedEdge} disabled={!selectedId}><Save className="mr-2 size-4" />Sửa edge đã chọn</Button>
          </div>
          <Button className="w-full" variant="outline" onClick={() => { checkpoint(); const next = topologyToFlow(generated); setNodes(next.nodes); setEdges(next.edges); }}><RotateCcw className="mr-2 size-4" />Reset layout</Button>
          <Button className="w-full" variant="outline" onClick={saveTemplate}><Shapes className="mr-2 size-4" />Lưu reusable template</Button>
          <p className="text-[10px] text-muted-foreground">Kéo node để đổi vị trí. Kéo từ handle phải sang handle trái để tạo edge.</p>
        </aside>
        <TopologyFlow
          key={selectedEventId}
          editable
          nodes={nodes}
          edges={edges}
          onNodesChange={(changes) => setNodes((current) => {
            const nextNodes = changes.applyTo(current);
            persistDraft(nextNodes, edges);
            return nextNodes;
          })}
          onEdgesChange={(changes) => setEdges((current) => {
            const nextEdges = changes.applyTo(current);
            persistDraft(nodes, nextEdges);
            return nextEdges;
          })}
          onConnect={(connection) => { checkpoint(); setEdges((current) => {
            const nextEdges = addEdge({ ...connection, label: edgeProtocol, type: 'smoothstep' }, current);
            persistDraft(nodes, nextEdges);
            return nextEdges;
          }); }}
          onNodeClick={(_event: React.MouseEvent, node: Node<DeviceNodeData>) => {
            setSelectedId(node.id);
            setDeviceName(node.data.topologyNode.label);
            setDeviceRole(node.data.topologyNode.role);
          }}
          onEdgeClick={(_event: React.MouseEvent, edge: Edge) => setSelectedId(edge.id)}
        />
      </div>
    </div>
  );
}
