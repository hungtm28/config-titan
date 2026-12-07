import type { Event } from '../domain/models';

export const OPERATIONAL_TIME_ZONE = 'Asia/Ho_Chi_Minh';
export const DEFAULT_OPERATIONAL_CUTOFF = '05:00';

export function operationalDateAtUtc(now: Date, cutoff = DEFAULT_OPERATIONAL_CUTOFF) {
  const dateParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: OPERATIONAL_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: OPERATIONAL_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
  const [hours, minutes] = time.split(':').map(Number);
  const [cutoffHours, cutoffMinutes] = cutoff.split(':').map(Number);
  const localDate = `${dateParts.find((part) => part.type === 'year')?.value}-${dateParts.find((part) => part.type === 'month')?.value}-${dateParts.find((part) => part.type === 'day')?.value}`;
  if (hours * 60 + minutes >= cutoffHours * 60 + cutoffMinutes) return localDate;
  const previous = new Date(`${localDate}T12:00:00+07:00`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  return previous.toISOString().slice(0, 10);
}

function shiftDate(date: string, days: number) {
  const shifted = new Date(`${date}T12:00:00+07:00`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

export function retainRollingEvents(
  events: readonly Event[],
  now = new Date(),
  cutoff = DEFAULT_OPERATIONAL_CUTOFF,
  activeEventIds: ReadonlySet<string> = new Set(),
) {
  const operationalToday = operationalDateAtUtc(now, cutoff);
  const firstRetainedDate = shiftDate(operationalToday, -2);
  return events.filter((event) =>
    event.checklistDate >= firstRetainedDate || activeEventIds.has(event.id),
  );
}

export function reconcileEvents(previous: readonly Event[], incoming: readonly Event[]) {
  const previousByIdentity = new Map(previous.map((event) => [event.identityKey, event]));
  const incomingByIdentity = new Map<string, Event>();
  for (const event of incoming) {
    const prior = previousByIdentity.get(event.identityKey);
    const existing = incomingByIdentity.get(event.identityKey);
    if (existing) {
      incomingByIdentity.set(event.identityKey, {
        ...existing,
        sourceCoordinates: [...existing.sourceCoordinates, ...event.sourceCoordinates],
        legacyIds: [...new Set([...(existing.legacyIds ?? []), event.id])],
      });
      continue;
    }
    incomingByIdentity.set(event.identityKey, {
      ...event,
      legacyIds: [...new Set([...(prior?.legacyIds ?? []), ...(event.legacyIds ?? []), ...(prior && prior.id !== event.id ? [prior.id] : [])])],
    });
  }
  return [...incomingByIdentity.values()];
}
