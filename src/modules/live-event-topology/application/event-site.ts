import type { Event } from '../domain/models';

export const DEFAULT_EVENT_SITE: Exclude<Event['site'], 'unknown'> = 'HN';
export type EventSiteFilter = 'HN' | 'HCM' | 'all';

export function visibleEventsForSite(events: readonly Event[], site: EventSiteFilter = DEFAULT_EVENT_SITE) {
  return site === 'all' ? [...events] : events.filter((event) => event.site === site);
}
