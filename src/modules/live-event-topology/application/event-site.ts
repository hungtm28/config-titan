import type { Event } from '../domain/models';

export const DEFAULT_EVENT_SITE: Event['site'] = 'HN';

export function visibleEventsForSite(events: readonly Event[], site = DEFAULT_EVENT_SITE) {
  return events.filter((event) => event.site === site);
}
