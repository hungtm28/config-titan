import type { DeviceRole, TopologyTemplate } from './models';

const contribution: DeviceRole = 'contribution';
const decoder: DeviceRole = 'decoder';
const encoder: DeviceRole = 'encoder';
const transcoder: DeviceRole = 'transcoder';
const origin: DeviceRole = 'origin';
const distribution: DeviceRole = 'distribution';

function template(
  id: string,
  name: string,
  matchKinds: string[],
  roles: DeviceRole[],
  links: Array<[DeviceRole, DeviceRole]>,
): TopologyTemplate {
  return {
    id,
    name,
    version: 1,
    description: `Semantic topology template for ${name}.`,
    matchKinds,
    roles: roles.map((role, index) => ({
      role,
      required: index < roles.length - 1,
      minimum: 1,
    })),
    edges: links.map(([fromRole, toRole], index) => ({
      id: `edge-${index + 1}`,
      fromRole,
      toRole,
      optional: false,
    })),
  };
}

export const topologyTemplates: readonly TopologyTemplate[] = [
  template('contribution-srt', 'SRT Contribution', ['srt', 'contribution'], [contribution, decoder, origin, distribution], [
    [contribution, decoder], [decoder, origin], [origin, distribution],
  ]),
  template('contribution-satellite', 'Satellite Contribution', ['satellite'], [contribution, decoder, transcoder, distribution], [
    [contribution, decoder], [decoder, transcoder], [transcoder, distribution],
  ]),
  template('studio-talk', 'Studio Talk', ['studio', 'talk'], [encoder, origin, distribution], [
    [encoder, origin], [origin, distribution],
  ]),
  template('direct-feed', 'Direct Feed', ['direct', 'feed'], [origin, distribution], [[origin, distribution]]),
  template('dual-site', 'Dual Site', ['dual-site', 'multi-site'], [contribution, decoder, origin, encoder, distribution], [
    [contribution, decoder], [decoder, origin], [encoder, origin], [origin, distribution],
  ]),
];
