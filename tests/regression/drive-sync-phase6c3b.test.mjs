import assert from 'node:assert/strict';
import test from 'node:test';
import {
  operationalDateAtUtc,
  reconcileEvents,
  retainRollingEvents,
} from '../../src/modules/live-event-topology/application/rolling-cache.ts';
import { visibleEventsForSite } from '../../src/modules/live-event-topology/application/event-site.ts';
import { DriveSyncManager } from '../../src/modules/live-event-topology/server/drive-sync-manager.ts';
import { generateTopology } from '../../src/modules/live-event-topology/application/generate-topology.ts';
import { WorkbookXlsxParser } from '../../src/modules/live-event-topology/adapters/local-xlsx/xlsx-parser.ts';
import { monitoringDeviceIds } from '../../src/modules/live-event-topology/application/monitoring-inventory.ts';

function event(id, date, site = 'HN', allocationOverrides = {}) {
  return {
    id,
    identityKey: `identity:${id}`,
    deduplicationKey: id,
    broadcastInstance: date,
    title: `Event ${id}`,
    checklistDate: date,
    startsAt: `${date}T10:00:00+07:00`,
    endsAt: `${date}T11:00:00+07:00`,
    timeZone: 'Asia/Ho_Chi_Minh',
    site,
    contributionType: 'srt',
    format: 'hd',
    eventType: 'synthetic',
    sourceFingerprint: `source:${id}`,
    sourceCoordinates: [{ worksheet: '01', row: 1 }],
    lifecycle: 'upcoming',
    sourceState: 'active',
    needsReview: [],
    allocations: allocationOverrides.allocations ?? [],
  };
}

function metadata(version = '1') {
  return {
    id: 'drive-file',
    name: 'checklist.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    modifiedTime: '2026-12-07T00:00:00Z',
    version,
    md5Checksum: `md5-${version}`,
    size: 100,
  };
}

function result(events, version = '1') {
  return {
    changed: true,
    metadata: metadata(version),
    sourceVersion: `md5:md5-${version}`,
    snapshot: { revision: `md5:md5-${version}`, loadedAt: '2026-12-07T00:00:00Z', events },
  };
}

function manager(providerFactory, now = () => new Date('2026-12-07T06:00:00+07:00')) {
  process.env.HEADEND_DRIVE_ALLOWED_FILE_IDS = 'drive-file';
  const value = new DriveSyncManager({
    intervalMs: 1_000,
    timeoutMs: 30,
    maxBackoffMs: 4_000,
    now,
    isConfigured: () => true,
    createProvider: providerFactory,
  });
  value.configure({ fileId: 'drive-file', month: 12, year: 2026 });
  return value;
}

test('Business: operational day uses 05:00 Asia/Ho_Chi_Minh cutoff', () => {
  assert.equal(operationalDateAtUtc(new Date('2026-12-06T21:59:00Z')), '2026-12-06');
  assert.equal(operationalDateAtUtc(new Date('2026-12-06T22:00:00Z')), '2026-12-07');
});

test('Business: rolling cache keeps today, two prior days, future and active exception', () => {
  const events = [
    event('expired', '2026-12-04'),
    event('old-active', '2026-12-04'),
    event('day-minus-two', '2026-12-05'),
    event('today', '2026-12-07'),
    event('future', '2026-12-20'),
  ];
  const retained = retainRollingEvents(events, new Date('2026-12-07T06:00:00+07:00'), '05:00', new Set(['old-active']));
  assert.deepEqual(retained.map((item) => item.id), ['old-active', 'day-minus-two', 'today', 'future']);
});

test('Business: reconciliation deduplicates stable Event identities', () => {
  const first = event('old-id', '2026-12-07');
  const changed = { ...event('new-id', '2026-12-07'), identityKey: first.identityKey, sourceCoordinates: [{ worksheet: '01', row: 2 }] };
  const reconciled = reconcileEvents([first], [changed, changed]);
  assert.equal(reconciled.length, 1);
  assert.equal(reconciled[0].id, 'new-id');
  assert.ok(reconciled[0].legacyIds.includes('old-id'));
  assert.equal(reconciled[0].sourceCoordinates.length, 2);
});

test('Business: unchanged metadata avoids repeat downloads through provider result', async () => {
  const cache = manager(() => ({ sync: async () => ({ ...result([event('one', '2026-12-07')]), changed: false }) }));
  const first = await cache.sync();
  assert.equal(first.changed, false);
  assert.equal(cache.getStatus().eventCount, 1);
});

test('Business: concurrent sync is single-flight', async () => {
  let calls = 0;
  const cache = manager(() => ({
    sync: async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return result([event('one', '2026-12-07')]);
    },
  }));
  const [left, right] = await Promise.all([cache.sync(), cache.sync()]);
  assert.equal(calls, 1);
  assert.strictEqual(left, right);
});

test('Business: timeout marks a good snapshot stale', async () => {
  let fail = false;
  const cache = manager(() => ({
    sync: async () => {
      if (fail) return await new Promise((resolve) => setTimeout(resolve, 100));
      return result([event('one', '2026-12-07')]);
    },
  }));
  await cache.sync();
  fail = true;
  await assert.rejects(cache.sync(), /DRIVE_SYNC_TIMEOUT/);
  assert.equal(cache.getStatus().status, 'stale');
  assert.equal(cache.getSnapshot().events.length, 1);
});

test('Business: restart without memory reports No Data after scheduled failure', async () => {
  const restarted = manager(() => ({ sync: async () => { throw new Error('DRIVE_METADATA_503'); } }));
  await assert.rejects(restarted.sync('scheduled'), /DRIVE_METADATA_503/);
  assert.equal(restarted.getStatus().status, 'no-data');
  assert.equal(restarted.getSnapshot(), undefined);
});

test('Business: HN First hides HCM Event but preserves cross-site backup allocation', () => {
  const hn = event('hn', '2026-12-07', 'HN', {
    allocations: [{
      id: 'allocation',
      eventId: 'hn',
      rawRole: 'backup',
      role: 'transcoder',
      kind: 'device',
      branch: 'backup',
      sourceCoordinate: { worksheet: '01', row: 1 },
      deviceCandidates: [{ name: 'HCM backup', deviceId: 'device-hcm', branch: 'backup', confidence: 'inferred', site: 'HCM' }],
      jobCandidates: [],
      warnings: [],
    }],
  });
  const hiddenHcm = event('hcm', '2026-12-07', 'HCM');
  assert.deepEqual(visibleEventsForSite([hn, hiddenHcm]).map((item) => item.id), ['hn']);
  const topology = generateTopology(hn, '2026-12-07T00:00:00Z');
  assert.ok(topology.nodes.some((node) => node.deviceId === 'device-hcm' && node.site === 'HCM'));
});

test('Business: HN parsing preserves GW backup and NEA-Live HCM physical endpoints', () => {
  const result = new WorkbookXlsxParser().parse({
    sheets: [{
      name: '07',
      rows: [
        ['CHECKLIST SỰ KIỆN HN'],
        ['Site', 'Time', 'Tên Chương Trình', 'Gateway', 'Trancoder Backup', 'NEA-Live Main'],
        ['HN', '10:00 - 11:00', 'Synthetic HN backup', 'GW 64 HCM', 'HCM Transcoder Backup', '192.0.2.223\n192.0.2.224\nChannel-A'],
      ],
    }],
  }, { selectedMonth: 12, selectedYear: 2026, sourceId: 'synthetic-hn-backup' });
  const topology = generateTopology(result.events[0], '2026-12-07T00:00:00Z');
  assert.ok(topology.nodes.some((node) => node.label === 'GW 64 HCM' && node.site === 'HCM'));
  assert.ok(topology.nodes.some((node) => node.role === 'transcoder' && node.branch === 'backup' && node.site === 'HCM'));
  assert.ok(topology.nodes.some((node) => node.label === 'NEA-Live Main' && node.site === 'HCM'));
  assert.ok(topology.nodes.some((node) => node.label === 'NEA-Live Slave' && node.site === 'HCM'));
});

test('Business: KUMO remains topology-only and is excluded from monitoring inventory', () => {
  const topology = {
    eventId: 'event',
    templateId: null,
    generatedAt: '2026-12-07T00:00:00Z',
    revision: '1',
    nodes: [
      { id: 'kumo', eventId: 'event', semanticKey: 'kumo', role: 'processor', kind: 'device', label: 'KUMO', deviceId: 'kumo:1', branch: 'unknown', origin: 'generated', evidence: 'Checklist', connectionConfidence: 'verified', verificationState: 'verified', stateSource: 'none', state: 'unknown', placeholder: false },
      { id: 'nea', eventId: 'event', semanticKey: 'nea', role: 'origin', kind: 'device', label: 'NEA-Live', deviceId: 'nea:1', branch: 'main', origin: 'generated', evidence: 'Checklist', connectionConfidence: 'verified', verificationState: 'verified', stateSource: 'none', state: 'unknown', placeholder: false },
    ],
    edges: [],
    warnings: [],
  };
  assert.deepEqual(monitoringDeviceIds([topology]), ['nea:1']);
});
