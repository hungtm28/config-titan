import type { ManualOverride } from '../domain/models';
import type { OverridePersistence } from '../ports/persistence';

const defaultStorageKey = 'headend-studio:live-event-topology:overrides:v1';

export class LocalStorageOverridePersistence implements OverridePersistence {
  constructor(
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly key = defaultStorageKey,
  ) {}

  list(eventId?: string): ManualOverride[] {
    const raw = this.storage.getItem(this.key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('Invalid local override storage payload.');
    const overrides = parsed as ManualOverride[];
    return eventId ? overrides.filter((override) => override.eventId === eventId) : overrides;
  }

  save(override: ManualOverride): void {
    const overrides = this.list();
    const index = overrides.findIndex((candidate) => candidate.id === override.id);
    if (index >= 0) overrides[index] = override;
    else overrides.push(override);
    this.storage.setItem(this.key, JSON.stringify(overrides));
  }

  remove(id: string): void {
    this.storage.setItem(this.key, JSON.stringify(this.list().filter((override) => override.id !== id)));
  }
}
