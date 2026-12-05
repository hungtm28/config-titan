import type { Event, EventHealth } from '../domain/models';

export function isChecklistDateActive(
  events: Event[],
  date: string,
  lifecycle: Record<string, { status: string }>,
  now: number,
) {
  return events.some((event) =>
    event.checklistDate === date
    && lifecycle[event.id]?.status !== 'ended'
    && lifecycle[event.id]?.status !== 'deleted'
    && Date.parse(event.endsAt) >= now,
  );
}

export function validatePinnedEvent(events: Event[], pinnedId: string | undefined, monitoringDate: string) {
  return events.some((event) => event.id === pinnedId && event.checklistDate === monitoringDate)
    ? pinnedId
    : undefined;
}

export function sortMonitoredEvents(events: Event[], health: EventHealth[]) {
  const ranks = { critical: 3, warning: 2, offline: 4, healthy: 1, unknown: 0 };
  return [...events].sort((a, b) => {
    const rankDiff = (ranks[health.find((item) => item.eventId === b.id)?.health ?? 'unknown'] ?? 0)
      - (ranks[health.find((item) => item.eventId === a.id)?.health ?? 'unknown'] ?? 0);
    return rankDiff || a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id);
  });
}

export function eventNeedsConfirmation(event: Event, lifecycleStatus: string | undefined, now: number) {
  return lifecycleStatus !== 'ended' && lifecycleStatus !== 'deleted' && Date.parse(event.endsAt) < now;
}
