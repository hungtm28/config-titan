import type { GeneratedTopology } from '../domain/models';

export function mergeTopologyOverride(generated: GeneratedTopology, saved?: GeneratedTopology) {
  if (!saved) return generated;
  const manualNodes = saved.nodes.filter((node) => node.origin === 'manual' && node.id.startsWith('manual-'));
  const manualEdges = saved.edges.filter((edge) =>
    edge.origin === 'manual' && (edge.from.startsWith('manual-') || edge.to.startsWith('manual-')),
  );
  return {
    ...generated,
    nodes: [...generated.nodes, ...manualNodes],
    edges: [...generated.edges, ...manualEdges],
    warnings: [
      ...generated.warnings,
      ...(saved.revision !== generated.revision && saved.revision !== `${generated.revision}:manual`
        ? ['Saved editor data conflicted with refreshed Checklist allocation; generated device data was retained.']
        : []),
    ],
  };
}
