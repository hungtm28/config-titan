import type { GeneratedTopology } from '../domain/models';

export function monitoringDeviceIds(topologies: readonly GeneratedTopology[]) {
  return [...new Set(topologies.flatMap((topology) => topology.nodes.flatMap((node) =>
    node.deviceId && !/kumo/i.test(node.label) ? [node.deviceId] : [],
  )))];
}
