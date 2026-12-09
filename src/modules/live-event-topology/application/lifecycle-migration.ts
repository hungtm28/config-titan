import type { Event } from '../domain/models';

export type MigratableLifecycle = {
  eventId: string;
  identityKey?: string;
  status: 'active' | 'ended' | 'deleted';
  updatedAt: string;
};

export function migrateLifecycle(overrides: MigratableLifecycle[], events: Event[]) {
  return Object.fromEntries(overrides.map((override) => {
    const event = events.find((candidate) =>
      candidate.id === override.eventId
      || candidate.legacyIds?.includes(override.eventId)
      || override.identityKey !== undefined && candidate.identityKey === override.identityKey,
    );
    return event
      ? [event.id, { ...override, eventId: event.id, identityKey: event.identityKey }]
      : [override.eventId, override];
  }));
}
