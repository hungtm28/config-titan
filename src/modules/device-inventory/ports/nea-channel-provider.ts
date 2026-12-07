import type { LogicalDeviceGroup } from '../domain/models';

export interface ChannelAssociationEvidence {
  channelIdentity: string;
  sourceEvidence: string[];
  outputEvidence: string[];
  mediaTrackEvidence: string[];
  verifiedPhysicalDeviceIds: string[];
}

export interface NeaChannelProvider {
  readonly id: string;
  discoverChannels(input: Pick<LogicalDeviceGroup, 'eventId' | 'channelIdentity' | 'channelName'>): Promise<ChannelAssociationEvidence[]>;
  associateChannel(group: LogicalDeviceGroup): Promise<ChannelAssociationEvidence>;
}
