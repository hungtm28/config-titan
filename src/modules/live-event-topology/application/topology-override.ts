import type { GeneratedTopology, TopologyEdge, TopologyNode, TopologyOverrideDelta } from '../domain/models';

function endpointKey(node: TopologyNode) {
  return `${node.role}|${node.branch}|${node.site ?? ''}|${node.managementIp ?? node.deviceId ?? node.label}`;
}

function remapEndpoint(nodeId: string, generated: GeneratedTopology, saved?: GeneratedTopology) {
  if (generated.nodes.some((node) => node.id === nodeId)) return nodeId;
  const oldNode = saved?.nodes.find((node) => node.id === nodeId);
  if (!oldNode) return undefined;
  const matches = generated.nodes.filter((node) => endpointKey(node) === endpointKey(oldNode));
  return matches.length === 1 ? matches[0].id : undefined;
}

function deltaFromLegacy(generated: GeneratedTopology, saved: GeneratedTopology): TopologyOverrideDelta {
  const generatedEdgeKeys = new Set(generated.edges.map((edge) => `${edge.from}->${edge.to}`));
  const manualEdges = saved.edges
    .filter((edge) => edge.origin === 'manual')
    .flatMap((edge) => {
      const from = remapEndpoint(edge.from, generated, saved);
      const to = remapEndpoint(edge.to, generated, saved);
      return from && to && !generatedEdgeKeys.has(`${from}->${to}`)
        ? [{ ...edge, eventId: generated.eventId, from, to }]
        : [];
    });
  return {
    eventIdentityKey: generated.eventIdentityKey ?? '',
    baseRevision: saved.revision,
    nodePositions: Object.fromEntries(saved.nodes.flatMap((oldNode) => {
      const newId = remapEndpoint(oldNode.id, generated, saved);
      return newId && oldNode.position ? [[newId, oldNode.position]] : [];
    })),
    hiddenNodeIds: [],
    manualNodes: saved.nodes.filter((node) => node.origin === 'manual' && node.id.startsWith('manual-')),
    manualEdges,
    removedEdgeIds: saved.revision
      ? generated.edges.filter((edge) => !saved.edges.some((candidate) => {
          const from = remapEndpoint(candidate.from, generated, saved);
          const to = remapEndpoint(candidate.to, generated, saved);
          return from === edge.from && to === edge.to;
        })).map((edge) => edge.id)
      : [],
    updatedAt: new Date(0).toISOString(),
  };
}

export function normalizeTopologyOverride(generated: GeneratedTopology, saved: TopologyOverrideDelta | GeneratedTopology): TopologyOverrideDelta {
  return 'eventIdentityKey' in saved && 'nodePositions' in saved
    ? saved
    : deltaFromLegacy(generated, saved);
}

export function mergeTopologyOverride(generated: GeneratedTopology, saved?: TopologyOverrideDelta | GeneratedTopology) {
  if (!saved) return generated;
  const delta = normalizeTopologyOverride(generated, saved);
  const availableNodeIds = new Set(generated.nodes.map((node) => node.id));
  const manualNodes = delta.manualNodes.filter((node) => node.origin === 'manual');
  const allNodeIds = new Set([...availableNodeIds, ...manualNodes.map((node) => node.id)]);
  const removedEdgeIds = new Set(delta.removedEdgeIds);
  const generatedEdges = generated.edges.filter((edge) => !removedEdgeIds.has(edge.id));
  const manualEdges: TopologyEdge[] = [];
  const conflicts: string[] = [];
  for (const edge of delta.manualEdges) {
    if (!allNodeIds.has(edge.from) || !allNodeIds.has(edge.to)) {
      conflicts.push(`Manual edge ${edge.id} is no longer valid because an endpoint disappeared.`);
    } else {
      manualEdges.push(edge);
    }
  }
  const nodes = [...generated.nodes, ...manualNodes]
    .filter((node) => !delta.hiddenNodeIds.includes(node.id))
    .map((node) => ({
      ...node,
      position: delta.nodePositions[node.id] ?? node.position,
    }));
  if (delta.baseRevision !== generated.revision) {
    conflicts.push('Saved editor metadata was created for a different Checklist allocation; compatible manual edits were retained.');
  }
  return {
    ...generated,
    nodes,
    edges: [...generatedEdges, ...manualEdges],
    warnings: [
      ...generated.warnings,
      ...conflicts,
    ],
  };
}
