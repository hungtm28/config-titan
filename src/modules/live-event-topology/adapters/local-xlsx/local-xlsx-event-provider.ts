import type { EventProvider, EventProviderSnapshot } from '../../ports/event-provider';
import type { XlsxParseOptions } from '../../ports/xlsx-parser';
import { WorkbookXlsxParser } from './xlsx-parser';

export class LocalXlsxEventProvider implements EventProvider {
  readonly id = 'local-xlsx';

  constructor(
    private readonly bytes: ArrayBuffer | Uint8Array,
    private readonly options: XlsxParseOptions,
    private readonly parser = new WorkbookXlsxParser(),
  ) {}

  async loadEvents(): Promise<EventProviderSnapshot> {
    const parsed = this.parser.parseBytes(this.bytes, this.options);
    const result = await parsed;
    return {
      revision: `xlsx:${result.events.map((event) => event.sourceFingerprint).sort().join('|')}`,
      loadedAt: new Date().toISOString(),
      events: result.events,
    };
  }
}
