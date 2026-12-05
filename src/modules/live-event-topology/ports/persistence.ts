import type { ManualOverride } from '../domain/models';

export interface OverridePersistence {
  list(eventId?: string): ManualOverride[];
  save(override: ManualOverride): void;
  remove(id: string): void;
}
