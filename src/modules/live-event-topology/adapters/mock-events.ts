import type { Event } from '../domain/models';
import type { EventProvider, EventProviderSnapshot } from '../ports/event-provider';

const titles = [
  ['Mock Community Program', 'HN', 'studio'],
  ['Mock Championship Feed', 'HCM', 'srt contribution'],
  ['Mock Satellite Showcase', 'HCM', 'satellite'],
  ['Mock Direct Bulletin', 'HN', 'direct feed'],
  ['Mock Dual Site Concert', 'HCM', 'dual-site'],
  ['Mock Regional Talk', 'HN', 'talk'],
] as const;

export const mockEvents: Event[] = titles.map(([title, site, eventType], index) => ({
  id: `mock-event-${index + 1}`,
  identityKey: `mock:${index + 1}`,
  deduplicationKey: `mock:${index + 1}`,
  broadcastInstance: `mock:${index + 1}:1`,
  title,
  checklistDate: `2026-01-${String(index + 10).padStart(2, '0')}`,
  startsAt: `2026-01-${String(index + 10).padStart(2, '0')}T${String(8 + index).padStart(2, '0')}:00:00+07:00`,
  endsAt: `2026-01-${String(index + 10).padStart(2, '0')}T${String(10 + index).padStart(2, '0')}:00:00+07:00`,
  timeZone: 'Asia/Ho_Chi_Minh',
  site,
  contributionType: eventType.includes('satellite') ? 'satellite' : eventType.includes('srt') ? 'srt' : eventType.includes('talk') ? 'studio-talk' : eventType.includes('direct') ? 'direct-feed' : 'unknown',
  format: 'hd',
  eventType,
  sourceFingerprint: `mock:2026-01:event-${index + 1}`,
  sourceCoordinates: [{ worksheet: String(index + 10), row: index + 2 }],
  lifecycle: index === 5 ? 'upcoming' : 'active',
  sourceState: 'active',
  needsReview: [],
  allocations: [
    { role: 'contribution' as const, rawRole: eventType.includes('satellite') ? 'Satellite' : 'SRT source', name: `SOURCE-${index + 1}`, branch: 'main' as const },
    { role: 'decoder' as const, rawRole: 'Decoder Main', name: `DECODER-${index + 1}A`, branch: 'main' as const },
    { role: 'decoder' as const, rawRole: 'Decoder Backup', name: `DECODER-${index + 1}B`, branch: 'backup' as const },
    { role: 'processor' as const, rawRole: 'Cabin', name: `CABIN-${index + 1}`, branch: 'unknown' as const },
    { role: 'encoder' as const, rawRole: 'Encoder', name: `ENCODER-${index + 1}`, branch: 'main' as const },
    { role: 'origin' as const, rawRole: 'NEA-Live', name: `ORIGIN-${index + 1}`, branch: 'main' as const },
  ].map((item, allocationIndex) => ({
    id: `mock-allocation-${index + 1}-${allocationIndex + 1}`,
    eventId: `mock-event-${index + 1}`,
    rawRole: item.rawRole,
    role: item.role,
    kind: 'device',
    branch: item.branch,
    sourceCoordinate: { worksheet: String(index + 10), row: index + 2, column: String(allocationIndex + 1) },
    deviceCandidates: [{ name: item.name, deviceId: `mock-device-${index + 1}-${item.role}-${item.branch}`, branch: item.branch, confidence: 'inferred' as const }],
    jobCandidates: allocationIndex === 4 ? [{ id: `mock-job-${index + 1}`, name: `Sanitized job ${index + 1}`, confidence: 'inferred' as const }] : [],
    warnings: [],
  })),
}));

export class MockEventProvider implements EventProvider {
  readonly id = 'mock-events';

  constructor(private readonly events: readonly Event[] = mockEvents) {}

  async loadEvents(): Promise<EventProviderSnapshot> {
    return {
      revision: 'mock-v1',
      loadedAt: new Date(0).toISOString(),
      events: this.events.map((event) => structuredClone(event)),
    };
  }
}
