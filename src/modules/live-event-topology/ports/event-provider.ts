import type { Event } from '../domain/models';

export interface EventProviderSnapshot {
  revision: string;
  loadedAt: string;
  events: Event[];
}

export interface EventProvider {
  readonly id: string;
  loadEvents(): Promise<EventProviderSnapshot>;
}
