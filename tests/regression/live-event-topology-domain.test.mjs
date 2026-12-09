import assert from 'node:assert/strict';
import test from 'node:test';
import { nodeMonitoringVisual } from '../../src/modules/live-event-topology/application/node-monitoring-state.ts';
import { aggregateDailyAlarms } from '../../src/modules/live-event-topology/application/daily-alarms.ts';
import { WorkbookXlsxParser } from '../../src/modules/live-event-topology/adapters/local-xlsx/xlsx-parser.ts';
import { parseSignalReference } from '../../src/modules/live-event-topology/adapters/local-xlsx/xlsx-parser.ts';
import { parseEncoderAllocation } from '../../src/modules/live-event-topology/adapters/local-xlsx/xlsx-parser.ts';
import { generateTopology } from '../../src/modules/live-event-topology/application/generate-topology.ts';
import { mockEvents } from '../../src/modules/live-event-topology/adapters/mock-events.ts';
import { rotateEvents } from '../../src/modules/live-event-topology/application/rotate-events.ts';
import { operationalDateAt } from '../../src/modules/live-event-topology/application/operational-date.ts';
import { eventNeedsConfirmation, isChecklistDateActive, sortMonitoredEvents, validatePinnedEvent } from '../../src/modules/live-event-topology/application/monitoring-state.ts';
import { mergeTopologyOverride } from '../../src/modules/live-event-topology/application/topology-override.ts';
import { migrateLifecycle } from '../../src/modules/live-event-topology/application/lifecycle-migration.ts';
import { parseVisibilityXml } from '../../src/modules/live-event-topology/adapters/local-xlsx/xlsx-visibility.ts';
import { GoogleDriveEventProvider } from '../../src/modules/live-event-topology/adapters/google-drive-xlsx/google-drive-event-provider.ts';
import { parseDriveFileId } from '../../src/modules/live-event-topology/adapters/google-drive-xlsx/drive-source.ts';
import { shouldReplaceEditorDraft } from '../../src/modules/live-event-topology/application/editor-sync.ts';
import { syntheticInventory } from '../../src/modules/device-inventory/adapters/synthetic-inventory.ts';
import { validateInventoryDocument } from '../../src/modules/device-inventory/domain/schema.ts';

test('Business: topology node severity prioritizes critical and warning alarms over workload', () => {
  const node = { state: 'healthy', branch: 'main' };
  const active = {
    reachability: 'reachable', workload: 'active', freshness: 'fresh',
    capabilities: { alarms: { observation: { alarms: [] } } },
  };
  assert.equal(nodeMonitoringVisual(node, active).label, 'Active');
  assert.equal(nodeMonitoringVisual(node, {
    ...active,
    capabilities: { alarms: { observation: { alarms: [{ severity: 'warning' }] } } },
  }).label, 'Warning Alarm');
  assert.equal(nodeMonitoringVisual(node, {
    ...active,
    capabilities: { alarms: { observation: { alarms: [
      { severity: 'warning' }, { severity: 'critical' },
    ] } } },
  }).label, 'Critical Alarm');
});

test('Business: topology node visual distinguishes idle and operational unknown states', () => {
  const node = { state: 'healthy', branch: 'backup' };
  assert.equal(nodeMonitoringVisual(node, {
    reachability: 'reachable', workload: 'idle', freshness: 'fresh', capabilities: {},
  }).label, 'Idle');
  assert.equal(nodeMonitoringVisual(node, {
    reachability: 'unknown', workload: 'unknown', freshness: 'no-data', capabilities: {},
  }).label, 'unknown · no-data');
  assert.equal(nodeMonitoringVisual(node, {
    reachability: 'unreachable', workload: 'unknown', freshness: 'stale', capabilities: {},
  }).label, 'Unreachable');
  assert.equal(nodeMonitoringVisual(node, {
    reachability: 'reachable', workload: 'active', freshness: 'stale', capabilities: {},
  }).label, 'Stale · Last known Active');
  assert.doesNotMatch(nodeMonitoringVisual(node, {
    reachability: 'reachable', workload: 'active', freshness: 'stale', capabilities: {},
  }).className, /border-emerald/);
  assert.equal(nodeMonitoringVisual(node, {
    reachability: 'reachable',
    workload: 'active',
    freshness: 'stale',
    capabilities: { alarms: { observation: { alarms: [{ severity: 'critical' }] } } },
  }).label, 'Stale · Last known Critical Alarm');
});

test('Business: XLSX rows identify sanitized multi-line HCM allocation', () => {
  const result = new WorkbookXlsxParser().parse({
    sheets: [{
      name: '15',
      rows: [
        ['HCM', 'Time', 'Program', 'Encoder'],
        ['', '23:00 - 01:00', 'Synthetic final', 'SANDBOX-A\nFalse\nSANDBOX-B'],
      ],
    }],
  }, { selectedMonth: 5, selectedYear: 2026, sourceId: 'synthetic-source' });

  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].site, 'HCM');
  assert.equal(result.events[0].allocations.length, 2);
  assert.match(result.events[0].endsAt, /^2026-05-16T01:00:00\+07:00$/);
  assert.doesNotMatch(JSON.stringify(result), /False/);
});

test('Business: topology generation is deterministic and data-driven without unavailable nodes', () => {
  const event = mockEvents[1];
  const topology = generateTopology(event, '2026-05-01T00:00:00Z');
  assert.equal(topology.nodes.length, event.allocations.length);
  assert.equal(topology.edges.length > 0, true);
  assert.equal(topology.nodes.every((node) => node.verificationState === 'unverified'), true);
  assert.equal(generateTopology(event, '2026-05-01T00:00:00Z').revision, topology.revision);

  const unresolved = generateTopology({ ...event, title: 'Synthetic unnamed event', eventType: 'custom', contributionType: 'unknown' }, '2026-05-01T00:00:00Z');
  assert.equal(unresolved.templateId, null);
  assert.equal(unresolved.nodes.length, event.allocations.length);
  assert.equal(unresolved.nodes.some((node) => node.label.includes('unavailable')), false);
});

test('Business: verified cross-site allocations retain main and backup evidence edges', () => {
  const event = structuredClone(mockEvents[1]);
  event.allocations = [
    ...event.allocations,
    {
      ...event.allocations.find((item) => item.role === 'decoder'),
      id: `${event.id}:decoder:backup`,
      branch: 'backup',
      role: 'decoder',
      deviceCandidates: [{
        ...event.allocations.find((item) => item.role === 'decoder').deviceCandidates[0],
        name: 'HCM backup decoder',
        site: 'HCM',
        deviceId: 'hcm-decoder-200',
        confidence: 'verified',
      }],
    },
  ];
  const inventory = validateInventoryDocument(syntheticInventory()).devices;
  const topology = generateTopology(event, '2026-05-01T00:00:00Z', inventory);
  assert.equal(topology.nodes.some((node) => node.branch === 'backup'), true);
  assert.equal(topology.edges.some((edge) =>
    topology.nodes.find((node) => node.id === edge.from)?.branch === 'backup'
      || topology.nodes.find((node) => node.id === edge.to)?.branch === 'backup',
  ), true);
});

test('Business: monitoring refresh never replaces an unsaved or saving editor draft', () => {
  assert.equal(shouldReplaceEditorDraft(false, false), true);
  assert.equal(shouldReplaceEditorDraft(true, false), false);
  assert.equal(shouldReplaceEditorDraft(false, true), false);
  assert.equal(shouldReplaceEditorDraft(true, true), false);
});

test('Business: rotation honors pin before critical alarms', () => {
  const decision = rotateEvents(
    [{ eventId: 'event-1', health: 'critical', alarmIds: ['alarm-1'], evaluatedAt: '2026-05-01T00:00:00Z' }],
    [{ id: 'alarm-1', scope: 'event', severity: 'critical', title: 'Synthetic', eventId: 'event-1', createdAt: '', updatedAt: '', sourceProvider: 'mock' }],
    { selectedEventId: 'event-2', pinnedEventId: 'event-2', paused: false, lastAdvancedAt: 0, acknowledgedAlarmIds: new Set() },
    20_000,
  );
  assert.equal(decision.eventId, 'event-2');
  assert.equal(decision.reason, 'pinned');
});

test('Business: XLSX parser supports HCM title-embedded time and explicit next day', () => {
  const result = new WorkbookXlsxParser().parse({
    sheets: [{
      name: '05',
      rows: [
        ['CHECKLIST SỰ KIỆN HCM'],
        ['Site', 'Tên Chương Trình', '', '1. Gateway', '4. Encoder', '5. Trancoder'],
        ['HCM', '02h20 ngày 6/12 Ngoại hạng Anh - Cabin HCM', 'Synthetic final', 'SANDBOX-GW', 'SANDBOX-ENC', 'SANDBOX-TX'],
      ],
    }],
  }, { selectedMonth: 12, selectedYear: 2026, sourceId: 'synthetic-hcm' });

  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].site, 'HCM');
  assert.equal(result.events[0].startsAt, '2026-12-06T02:20:00+07:00');
  assert.equal(result.events[0].checklistDate, '2026-12-05');
  assert.equal(result.events[0].sourceCoordinates[0].worksheet, '05');
  assert.match(result.events[0].title, /Synthetic final/);
  assert.equal(result.events[0].allocations.length, 3);
});

test('Business: worksheet date filtering keeps 03 and 05 events separate', () => {
  const result = new WorkbookXlsxParser().parse({
    sheets: [
      { name: '03', rows: [['Date', 'Time Thể Thao', 'Tên Chương Trình', '5a. Trancoder'], ['', '10h00', 'Synthetic day 03', '192.0.2.103']] },
      { name: '05', rows: [['Date', 'Time Thể Thao', 'Tên Chương Trình', '5a. Trancoder'], ['', '03h00 ngày 6/12', 'Synthetic day 05 overnight', '192.0.2.105']] },
    ],
  }, { selectedMonth: 12, selectedYear: 2026, sourceId: 'synthetic-days' });

  const day03 = result.events.filter((event) => event.checklistDate === '2026-12-03');
  const day05 = result.events.filter((event) => event.checklistDate === '2026-12-05');
  assert.equal(day03.length, 1);
  assert.equal(day03[0].sourceCoordinates[0].worksheet, '03');
  assert.equal(day05.length, 1);
  assert.equal(day05[0].sourceCoordinates[0].worksheet, '05');
  assert.equal(day05[0].startsAt, '2026-12-06T03:00:00+07:00');
});

test('Business: operational day cutoff changes at 05:00 without changing checklist date', () => {
  assert.equal(operationalDateAt('2026-12-06', '04:59', '05:00'), '2026-12-05');
  assert.equal(operationalDateAt('2026-12-06', '05:00', '05:00'), '2026-12-06');
});

test('Business: multiple rounds in one worksheet keep distinct titles IDs and allocations', () => {
  const result = new WorkbookXlsxParser().parse({
    sheets: [{
      name: '04',
      rows: [
        ['Date', 'Time Thể Thao', 'Tên Chương Trình', '2. Decoder (IP to SDI)', '5c. Job'],
        ['', '08:00', 'Synthetic Open - Vòng 1', 'DECODER-A', 'JOB-01'],
        ['', '08:00', 'Synthetic Open - Vòng 2', 'DECODER-B', 'JOB-02'],
      ],
    }],
  }, { selectedMonth: 12, selectedYear: 2026, sourceId: 'synthetic-rounds' });

  assert.equal(result.events[0].title, 'Synthetic Open - Vòng 1');
  assert.equal(result.events[1].title, 'Synthetic Open - Vòng 2');
  assert.notEqual(result.events[0].id, result.events[1].id);
  assert.equal(result.events[0].sourceCoordinates[0].row, 2);
  assert.equal(result.events[1].sourceCoordinates[0].row, 3);
  assert.equal(result.events[0].allocations[0].deviceCandidates[0].name, 'DECODER-A');
  assert.equal(result.events[1].allocations[0].deviceCandidates[0].name, 'DECODER-B');
  assert.equal(generateTopology(result.events[0], '2026-12-01T00:00:00.000Z').eventId, result.events[0].id);
  assert.equal(generateTopology(result.events[1], '2026-12-01T00:00:00.000Z').eventId, result.events[1].id);
});

test('Business: hidden rows and hidden worksheets are excluded without renumbering source rows', () => {
  const result = new WorkbookXlsxParser().parse({
    sheets: [
      {
        name: '05',
        hiddenRows: [2],
        rows: [
          ['Date', 'Time Thể Thao', 'Tên Chương Trình', '5a. Trancoder'],
          ['', '08:00', 'Synthetic hidden event', '192.0.2.10'],
          ['', '09:00', 'Synthetic visible event', '192.0.2.11'],
        ],
      },
      {
        name: '06',
        hidden: true,
        rows: [['Date', 'Time Thể Thao', 'Tên Chương Trình', '5a. Trancoder'], ['', '10:00', 'Synthetic hidden sheet', '192.0.2.12']],
      },
    ],
  }, { selectedMonth: 12, selectedYear: 2026, sourceId: 'synthetic-hidden' });
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].title, 'Synthetic visible event');
  assert.equal(result.events[0].sourceCoordinates[0].row, 3);
  assert.match(result.warnings.join(' '), /hidden/);
});

test('Business: deduplication is scoped to worksheet and checklist date', () => {
  const result = new WorkbookXlsxParser().parse({
    sheets: ['03', '04'].map((name) => ({
      name,
      rows: [['Date', 'Time Thể Thao', 'Tên Chương Trình', '5a. Trancoder'], ['', '08:00', 'Synthetic repeated event', '192.0.2.20']],
    })),
  }, { selectedMonth: 12, selectedYear: 2026, sourceId: 'synthetic-dedup' });
  assert.equal(result.events.length, 2);
  assert.notEqual(result.events[0].id, result.events[1].id);
});

test('Business: row insertion keeps Event identity and migrates lifecycle', () => {
  const parse = (inserted) => new WorkbookXlsxParser().parse({
    sheets: [{ name: '05', rows: [
      ['Date', 'Time Thể Thao', 'Tên Chương Trình', '5a. Trancoder'],
      ...(inserted ? [['', '', 'Synthetic note only', '']] : []),
      ['', '08:00', 'Synthetic stable event', '192.0.2.21'],
    ] }],
  }, { selectedMonth: 12, selectedYear: 2026, sourceId: 'synthetic-stable' });
  const before = parse(false).events[0];
  const after = parse(true).events[0];
  assert.equal(before.id, after.id);
  const migrated = migrateLifecycle([{ eventId: before.id, identityKey: before.identityKey, status: 'ended', updatedAt: '2026-01-01T00:00:00Z' }], after ? [after] : []);
  assert.equal(migrated[after.id].status, 'ended');
});

test('Business: pin is invalidated when monitoring a different checklist date', () => {
  const pinned = { ...mockEvents[0], id: 'event-pinned', identityKey: 'pinned', checklistDate: '2026-12-03' };
  assert.equal(validatePinnedEvent([pinned], pinned.id, '2026-12-03'), pinned.id);
  assert.equal(validatePinnedEvent([pinned], pinned.id, '2026-12-04'), undefined);
});

test('Business: refreshed allocation wins over stale saved topology', () => {
  const event = {
    ...mockEvents[0],
    id: 'event-refresh',
    identityKey: 'refresh',
    allocations: [{ ...mockEvents[0].allocations[0], deviceCandidates: [{ name: 'TITAN NEW', managementIp: '192.0.2.30', branch: 'main', confidence: 'verified' }] }],
  };
  const generated = generateTopology(event, '2026-12-01T00:00:00.000Z');
  const saved = {
    ...generated,
    revision: 'old-revision',
    nodes: generated.nodes.map((node) => ({ ...node, label: 'TITAN OLD', managementIp: '192.0.2.99' })),
  };
  const merged = mergeTopologyOverride(generated, saved);
  assert.equal(merged.nodes[0].label, 'TITAN NEW');
  assert.equal(merged.nodes[0].managementIp, '192.0.2.30');
  assert.match(merged.warnings.join(' '), /different Checklist allocation/);
});

test('Business: ambiguous many-to-many role mapping does not create all-to-all edges', () => {
  const event = {
    ...mockEvents[0],
    id: 'event-ambiguous',
    identityKey: 'ambiguous',
    allocations: [
      { ...mockEvents[0].allocations[0], role: 'decoder', branch: 'unknown', deviceCandidates: [{ name: 'DEC-A', branch: 'unknown', confidence: 'inferred' }, { name: 'DEC-B', branch: 'unknown', confidence: 'inferred' }] },
      { ...mockEvents[0].allocations[0], role: 'processor', branch: 'unknown', deviceCandidates: [{ name: 'PROC-A', branch: 'unknown', confidence: 'inferred' }, { name: 'PROC-B', branch: 'unknown', confidence: 'inferred' }] },
    ],
  };
  const topology = generateTopology(event, '2026-12-01T00:00:00.000Z');
  assert.equal(topology.edges.length, 0);
  assert.match(topology.warnings.join(' '), /ambiguous/);
});

test('Business: expired checklist date is archived without lifecycle mutation', () => {
  const event = { ...mockEvents[0], id: 'event-expired', identityKey: 'expired', checklistDate: '2026-12-03', endsAt: '2026-12-03T23:00:00+07:00' };
  assert.equal(isChecklistDateActive([event], '2026-12-03', {}, Date.parse('2026-12-05T00:00:00+07:00')), false);
  assert.equal(isChecklistDateActive([{ ...event, endsAt: '2026-12-05T23:00:00+07:00' }], '2026-12-03', {}, Date.parse('2026-12-05T00:00:00+07:00')), true);
});

test('Business: event sorting preserves health priority then start and stable ID', () => {
  const first = { ...mockEvents[0], id: 'event-b', identityKey: 'b', startsAt: '2026-12-05T10:00:00+07:00' };
  const second = { ...mockEvents[0], id: 'event-a', identityKey: 'a', startsAt: first.startsAt };
  const later = { ...mockEvents[0], id: 'event-c', identityKey: 'c', startsAt: '2026-12-05T11:00:00+07:00' };
  const sorted = sortMonitoredEvents([later, first, second], [{ eventId: later.id, health: 'warning', alarmIds: [] }]);
  assert.deepEqual(sorted.map((event) => event.id), [later.id, second.id, first.id]);
});

test('Business: same-branch role pairs require Job or unique endpoint evidence', () => {
  const allocation = (role, name, jobs) => ({
    ...mockEvents[0].allocations[0],
    role,
    branch: 'main',
    deviceCandidates: [{ name, branch: 'main', confidence: 'inferred' }],
    jobCandidates: jobs.map((job) => ({ name: job, confidence: 'inferred' })),
  });
  const event = {
    ...mockEvents[0],
    id: 'event-edge-evidence',
    identityKey: 'edge-evidence',
    allocations: [
      allocation('transcoder', 'TITAN A', ['H264_A', 'H265_A']),
      allocation('transcoder', 'TITAN B', ['H264_B', 'H265_B']),
      allocation('origin', 'NEA A', ['H264_A', 'H265_A']),
      allocation('origin', 'NEA B', ['H264_B', 'H265_B']),
    ],
  };
  const topology = generateTopology(event, '2026-12-01T00:00:00.000Z');
  assert.equal(topology.edges.length, 2);
  assert.equal(topology.edges.every((edge) => {
    const from = topology.nodes.find((node) => node.id === edge.from);
    const to = topology.nodes.find((node) => node.id === edge.to);
    return from.jobIds.some((job) => to.jobIds.includes(job));
  }), true);
});

test('Business: topology delta preserves manual additions and rejects dangling edges', () => {
  const generated = generateTopology(mockEvents[0], '2026-12-01T00:00:00.000Z');
  const endpoints = generated.nodes.slice(0, 2);
  const manualEdge = {
    id: 'manual-edge',
    eventId: generated.eventId,
    semanticKey: 'manual-edge',
    from: endpoints[0].id,
    to: endpoints[1].id,
    origin: 'manual',
    evidence: 'manual-editor',
    connectionConfidence: 'unknown',
    verificationState: 'unverified',
    stateSource: 'none',
    state: 'unknown',
    placeholder: false,
  };
  const delta = {
    eventIdentityKey: generated.eventIdentityKey,
    baseRevision: generated.revision,
    nodePositions: { [endpoints[0].id]: { x: 42, y: 84 } },
    hiddenNodeIds: [],
    manualNodes: [],
    manualEdges: [manualEdge],
    removedEdgeIds: generated.edges[0] ? [generated.edges[0].id] : [],
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
  const merged = mergeTopologyOverride(generated, delta);
  assert.equal(merged.nodes.find((node) => node.id === endpoints[0].id).position.x, 42);
  assert.equal(merged.edges.some((edge) => edge.id === 'manual-edge'), true);
  const missing = mergeTopologyOverride(generated, {
    ...delta,
    manualEdges: [{ ...manualEdge, to: 'missing-endpoint' }],
  });
  assert.equal(missing.edges.some((edge) => edge.id === 'manual-edge'), false);
  assert.match(missing.warnings.join(' '), /endpoint disappeared/);
});

test('Business: visibility XML supports boolean rows hidden sheets and namespaces', async () => {
  const result = await parseVisibilityXml(
    '<x:workbook xmlns:x="urn:test" xmlns:r="urn:r"><x:sheets><x:sheet name="05" state="veryHidden" r:id="rId1"/><x:sheet name="06" r:id="rId2"/></x:sheets></x:workbook>',
    '<x:Relationships xmlns:x="urn:test"><x:Relationship Id="rId1" Target="worksheets/sheet1.xml"/><x:Relationship Id="rId2" Target="worksheets/sheet2.xml"/></x:Relationships>',
    async (path) => path.endsWith('sheet1.xml')
      ? '<x:worksheet xmlns:x="urn:test"><x:sheetData><x:row r="2" hidden="true"/><x:row r="3" hidden="1"/></x:sheetData></x:worksheet>'
      : '<x:worksheet xmlns:x="urn:test"><x:sheetData><x:row r="4"/></x:sheetData></x:worksheet>',
  );
  assert.equal(result.complete, true);
  assert.equal(result.sheets[0].hidden, true);
  assert.deepEqual(result.sheets[0].hiddenRows, [2, 3]);
  assert.equal(result.sheets[1].hidden, false);
});

test('Business: dedup keeps broadcast instances separate across HN and HCM blocks', () => {
  const result = new WorkbookXlsxParser().parse({
    sheets: [{
      name: '05',
      rows: [
        ['CHECKLIST SỰ KIỆN HN'],
        ['Date', 'Time Thể Thao', 'Tên Chương Trình', '5a. Trancoder'],
        ['', '08:00', 'Synthetic repeated broadcast', '192.0.2.40'],
        ['', '08:00', 'Synthetic repeated broadcast', '192.0.2.40'],
        ['CHECKLIST SỰ KIỆN HCM'],
        ['Site', 'Tên Chương Trình', '', '5. Trancoder'],
        ['HCM', '08h00 Synthetic repeated broadcast', 'Synthetic final', '192.0.2.41'],
      ],
    }],
  }, { selectedMonth: 12, selectedYear: 2026, sourceId: 'synthetic-broadcasts' });
  assert.equal(result.events.length, 2);
  assert.equal(result.events[0].sourceCoordinates.length, 2);
  assert.notEqual(result.events[0].broadcastInstance, result.events[1].broadcastInstance);
  assert.notEqual(result.events[0].deduplicationKey, result.events[1].deduplicationKey);
});

test('Business: stable node identity survives allocation reordering', () => {
  const first = {
    ...mockEvents[0],
    id: 'event-order',
    identityKey: 'order',
    allocations: [
      { ...mockEvents[0].allocations[0], role: 'transcoder', branch: 'main', deviceCandidates: [{ name: 'A', deviceId: 'site:device-a', branch: 'main', confidence: 'verified' }] },
      { ...mockEvents[0].allocations[0], role: 'transcoder', branch: 'backup', deviceCandidates: [{ name: 'B', deviceId: 'site:device-b', branch: 'backup', confidence: 'verified' }] },
    ],
  };
  const second = { ...first, allocations: [...first.allocations].reverse() };
  const firstNodes = generateTopology(first, '2026-12-01T00:00:00.000Z').nodes;
  const secondNodes = generateTopology(second, '2026-12-01T00:00:00.000Z').nodes;
  assert.equal(firstNodes.find((node) => node.label === 'A').id, secondNodes.find((node) => node.label === 'A').id);
  assert.equal(firstNodes.find((node) => node.label === 'B').id, secondNodes.find((node) => node.label === 'B').id);
});

test('Business: operational clock marks overdue Events for confirmation without ending them', () => {
  const overdue = { ...mockEvents[0], endsAt: '2026-12-05T04:00:00+07:00' };
  assert.equal(eventNeedsConfirmation(overdue, undefined, Date.parse('2026-12-05T05:00:00+07:00')), true);
  assert.equal(eventNeedsConfirmation(overdue, 'ended', Date.parse('2026-12-05T05:00:00+07:00')), false);
});

test('Business: Drive URL validation accepts only supported Drive file references', () => {
  assert.equal(parseDriveFileId('https://drive.google.com/file/d/syntheticFileId123/view'), 'syntheticFileId123');
  assert.equal(parseDriveFileId('https://docs.google.com/spreadsheets/d/syntheticFileId123/edit'), 'syntheticFileId123');
  assert.equal(parseDriveFileId('https://docs.google.com/document/d/not-a-file'), undefined);
  assert.equal(parseDriveFileId('https://example.com/file/d/syntheticFileId123/view'), undefined);
  assert.equal(parseDriveFileId('not a file id'), undefined);
});

test('Business: Drive provider does not download or parse unchanged XLSX source', async () => {
  let downloads = 0;
  let parses = 0;
  const metadata = {
    id: 'syntheticFileId123',
    name: 'synthetic.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    size: 100,
    modifiedTime: '2026-12-01T00:00:00Z',
    version: '7',
    md5Checksum: 'synthetic-checksum',
  };
  const client = {
    async getMetadata() { return metadata; },
    async downloadXlsx() { downloads += 1; return new Uint8Array([80, 75]); },
  };
  const parser = {
    parse() { return { events: [], warnings: [], rejectedSheets: [] }; },
    async parseBytes() { parses += 1; return { events: [mockEvents[0]], warnings: [], rejectedSheets: [] }; },
  };
  const repository = (() => {
    let record;
    return {
      async get() { return record; },
      async put(_fileId, next) { record = next; },
    };
  })();
  const provider = new GoogleDriveEventProvider(
    metadata.id,
    { sourceId: metadata.id, selectedMonth: 12, selectedYear: 2026 },
    client,
    repository,
    1024,
    parser,
  );
  assert.equal((await provider.sync()).changed, true);
  assert.equal((await provider.sync()).changed, false);
  assert.equal(downloads, 1);
  assert.equal(parses, 1);
});

test('Business: Drive provider rejects oversized or non-XLSX metadata before download', async () => {
  let downloads = 0;
  const repository = { async get() {}, async put() {} };
  const parser = { parse() { throw new Error('unused'); }, async parseBytes() { throw new Error('unused'); } };
  const client = {
    async getMetadata() {
      return {
        id: 'syntheticFileId123',
        name: 'synthetic.xlsx',
        mimeType: 'application/pdf',
        size: 10,
        modifiedTime: '2026-12-01T00:00:00Z',
        version: '1',
      };
    },
    async downloadXlsx() { downloads += 1; return new Uint8Array(); },
  };
  const provider = new GoogleDriveEventProvider('syntheticFileId123', { sourceId: 'test', selectedMonth: 12, selectedYear: 2026 }, client, repository, 1024, parser);
  await assert.rejects(() => provider.sync(), /DRIVE_NOT_XLSX/);
  assert.equal(downloads, 0);
});

test('Business: Drive access roles enforce viewer test and operator sync boundaries', async () => {
  const { canAccess } = await import('../../src/modules/live-event-topology/domain/internal-role.ts');
  assert.equal(canAccess('viewer', 'viewer'), true);
  assert.equal(canAccess('viewer', 'operator'), false);
  assert.equal(canAccess('operator', 'operator'), true);
  assert.equal(canAccess('operator', 'admin'), false);
  assert.equal(canAccess('admin', 'admin'), true);
  assert.equal(canAccess(undefined, 'viewer'), false);
});

test('Business: HN Transcoder IPv4 preserves physical identity and management IP', () => {
  const result = new WorkbookXlsxParser().parse({
    sheets: [{
      name: '5/12',
      rows: [['Date', 'Time Thể Thao', 'Tên Chương Trình', '5a. Trancoder', '5b. Trancoder bk'], ['', '20h00', 'Synthetic IP devices', '192.0.2.184\n192.0.2.185', '192.0.2.186']],
    }],
  }, { selectedMonth: 12, selectedYear: 2026, sourceId: 'synthetic-ip-devices' });

  const candidates = result.events[0].allocations.flatMap((allocation) => allocation.deviceCandidates);
  assert.deepEqual(candidates.map((candidate) => candidate.name), ['TITAN 184', 'TITAN 185', 'TITAN 186']);
  assert.deepEqual(candidates.map((candidate) => candidate.managementIp), ['192.0.2.184', '192.0.2.185', '192.0.2.186']);
  assert.equal(result.events[0].checklistDate, '2026-12-05');
  const topology = generateTopology(result.events[0], '2026-12-01T00:00:00.000Z');
  assert.equal(topology.nodes.every((node) => node.managementIp !== undefined), true);
});

test('Business: old HN header uses cell signatures without treating Titan labels as fixed roles', () => {
  const result = new WorkbookXlsxParser().parse({
    sheets: [{
      name: '05',
      rows: [
        ['CHECKLIST SỰ KIỆN HN'],
        ['Site', 'Time Thể Thao', 'Tên Chương Trình', 'Source MAIN', 'Source BK', 'Cabin', 'RX Studio', 'Titan Encoder', 'Titan backup', 'Job', 'IP Multicast', 'Vleague / Esport', 'Thiết bị HT', 'Kênh sự kiện'],
        ['', '09h30 Synthetic SRT', 'Synthetic Match', '', '', 'x', 'GW 65: SOURCE-A\nGW 64: SOURCE-B', 'De 202: DECODER-A\nDe 203: DECODER-B', 'Cabin 1', 'Enc 216: ENCODER-A', 'SANDBOX-TX-A', 'SANDBOX-TX-B', 'JOB-A', 'su-kien-synthetic'],
      ],
    }],
  }, { selectedMonth: 12, selectedYear: 2026, sourceId: 'synthetic-old-hn' });

  const event = result.events[0];
  const roles = event.allocations.flatMap((allocation) => allocation.deviceCandidates.map((device) => `${allocation.role}:${device.name}`));
  assert.equal(event.site, 'HN');
  assert.equal(event.contributionType, 'srt');
  assert.equal(roles.some((value) => value === 'contribution:GW 65: SOURCE-A'), true);
  assert.equal(roles.some((value) => value === 'decoder:De 202: DECODER-A'), true);
  assert.equal(roles.some((value) => value === 'encoder:Enc 216: ENCODER-A'), true);
  assert.equal(event.allocations.flatMap((allocation) => allocation.jobCandidates.map((job) => job.name)).includes('JOB-A'), true);
  assert.equal(roles.some((value) => value.includes('unavailable')), false);
});

test('Business: satellite is contribution evidence, never Site', () => {
  const result = new WorkbookXlsxParser().parse({
    sheets: [{
      name: '06',
      rows: [
        ['CHECKLIST Vệ Tinh HCM'],
        ['Site', 'Time Thể Thao', 'Chương trình', 'Source', 'NS2000 Main', 'Encoder Titan', 'Job'],
        ['HCM', '16h00 Satellite', 'Synthetic Satellite Event', 'Satellite source', 'SANDBOX-RX', 'SANDBOX-ENC', 'SAT-JOB'],
      ],
    }],
  }, { selectedMonth: 12, selectedYear: 2026, sourceId: 'synthetic-satellite' });

  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].site, 'HCM');
  assert.equal(result.events[0].contributionType, 'satellite');
});

test('Business: Gateway suppresses upstream source nodes', () => {
  const result = new WorkbookXlsxParser().parse({
    sheets: [{
      name: '05',
      rows: [
        ['HN', 'Time Thể Thao', 'Tên Chương Trình', 'Source MAIN', 'INPUT Raw Main', '1. Gateway', '2. Decoder'],
        ['', '10h00 Synthetic Gateway Event', 'Synthetic Gateway Event', '9.101:5000', '9.101:5000', 'GW 65: TEST', 'DECODER-A'],
      ],
    }],
  }, { selectedMonth: 12, selectedYear: 2026, sourceId: 'gateway-source' });

  const topology = generateTopology(result.events[0], '2026-12-05T00:00:00Z');
  assert.equal(topology.nodes.some((node) => node.kind === 'signal-source'), false);
  assert.equal(topology.nodes.some((node) => node.label.includes('GW 65')), true);
});

test('Business: no Gateway creates deduplicated IP Signal Sources with VLAN', () => {
  const result = new WorkbookXlsxParser().parse({
    sheets: [{
      name: '05',
      rows: [
        ['Date', 'Time Thể Thao', 'Tên Chương Trình', 'INPUT Raw Main', 'INPUT Raw bk', '5a. Trancoder', 'Job'],
        ['', '10h00 Synthetic Direct Input', 'Synthetic Direct Input', '9.101:5000\n9.101:5000', '10.101:5001', 'SANDBOX-TX', 'DIRECT-JOB'],
      ],
    }],
  }, { selectedMonth: 12, selectedYear: 2026, sourceId: 'direct-source' });

  const topology = generateTopology(result.events[0], '2026-12-05T00:00:00Z');
  const sources = topology.nodes.filter((node) => node.kind === 'signal-source');
  assert.equal(sources.length, 2);
  assert.deepEqual(sources.map((source) => source.vlan).sort(), [50, 62]);
  assert.deepEqual(sources.map((source) => source.branch).sort(), ['backup', 'main']);
  assert.equal(topology.edges.some((edge) => sources.some((source) => source.id === edge.from)), true);
});

test('Business: abbreviated UDP and full references parse without inferring missing octets', () => {
  assert.deepEqual(parseSignalReference('9.101:5000'), {
    reference: '9.101:5000',
    protocol: 'other',
    port: 5000,
    vlan: 62,
  });

  assert.equal(parseSignalReference('comment only'), undefined);
  assert.equal(parseSignalReference('passphrase ABCD'), undefined);
  assert.deepEqual(parseSignalReference('udp://239.1.1.1:1234'), {
    reference: 'udp://239.1.1.1:1234',
    protocol: 'udp',
    port: 1234,
    vlan: undefined,
  });
});

test('Business: Encoder parser preserves channel and explicit VLAN output references', () => {
    const parsed = parseEncoderAllocation('Enc 216: HD_Cabin.3_SDI.2-3 (10.18)(9.18)');
    assert.deepEqual(parsed, [{
      suffix: '216',
      channelName: 'HD_Cabin.3_SDI.2-3',
      outputReferences: [
        { reference: '10.18', vlan: 50 },
        { reference: '9.18', vlan: 62 },
      ],
      rawValue: 'Enc 216: HD_Cabin.3_SDI.2-3 (10.18)(9.18)',
    }]);
    assert.deepEqual(parseEncoderAllocation('Encoder 217: Other (9.7) (10.8)').map((item) => item.outputReferences.map((output) => output.vlan)), [[62, 50]]);
    assert.equal(parseEncoderAllocation('Enc 218: Channel only')[0].outputReferences.length, 0);
    assert.equal(parseEncoderAllocation('Output (10.18) only').length, 0);
});

test('Business: multiple Encoder entries preserve all allocations and do not infer device from output', () => {
    const entries = parseEncoderAllocation('Enc 216: A (10.1)\nEncoder 217: B (9.2)');
    assert.equal(entries.length, 2);
    assert.deepEqual(entries.map((item) => item.suffix), ['216', '217']);
    assert.equal(parseEncoderAllocation('Channel (10.216)').length, 0);
});

test('Business: one resolved Encoder node aggregates multiple channel/output allocations', () => {
    const inventory = validateInventoryDocument(syntheticInventory()).devices;
    const base = mockEvents[0];
    const allocation = (index, channel, reference) => ({
      ...base.allocations[0],
      id: `enc-${index}`,
      role: 'encoder',
      branch: 'unknown',
      rawRole: '4. Encoder (SDI to IP)',
      rawValue: `Enc 216: ${channel} (${reference})`,
      deviceCandidates: [{ name: 'Enc 216', branch: 'unknown', confidence: 'inferred', site: 'HN' }],
      jobCandidates: [{ name: channel, confidence: 'inferred' }],
      channelNames: [channel],
      outputReferences: [{ reference, vlan: reference.startsWith('10.') ? 50 : 62 }],
    });
    const topology = generateTopology({
      ...base,
      allocations: [
        allocation(1, 'HD_Cabin.3_SDI.2-3', '10.18'),
        allocation(2, 'Cabin Secondary', '9.18'),
      ],
    }, '2026-12-09T00:00:00Z', inventory);
    const encoders = topology.nodes.filter((node) => node.deviceId === 'hn-encoder-216');
    assert.equal(encoders.length, 1);
    assert.deepEqual(encoders[0].channelNames.sort(), ['Cabin Secondary', 'HD_Cabin.3_SDI.2-3']);
    assert.deepEqual(encoders[0].outputReferences.map((item) => item.vlan).sort(), [50, 62]);
    assert.equal(encoders[0].managementUrl, `http://${encoders[0].managementIp}/`);
});

test('Business: IP Source can connect directly to Transcoder', () => {
  const result = new WorkbookXlsxParser().parse({
    sheets: [{
      name: '05',
      rows: [
        ['Date', 'Time Thể Thao', 'Tên Chương Trình', 'INPUT Raw Main', '5a. Trancoder', '6. NeaLine'],
        ['', '12h00 Synthetic Transcoder Feed', 'Synthetic Transcoder Feed', 'udp://239.1.1.2:5002', 'SANDBOX-TX', 'SANDBOX-NEA'],
      ],
    }],
  }, { selectedMonth: 12, selectedYear: 2026, sourceId: 'direct-transcoder' });
  const topology = generateTopology(result.events[0], '2026-12-05T00:00:00Z');
  assert.equal(topology.nodes[0].role, 'signal-source');
  assert.equal(topology.edges[0] !== undefined, true);
  assert.equal(topology.edges.some((edge) => edge.from === topology.nodes[0].id && topology.nodes.find((node) => node.id === edge.to)?.role === 'transcoder'), true);
});

test('Business: multiple TITAN IDs keep multiple Jobs on one physical node each', () => {
  const result = new WorkbookXlsxParser().parse({
    sheets: [{
      name: '05',
      rows: [
        ['CHECKLIST SỰ KIỆN HCM'],
        ['Site', 'Tên Chương Trình', '', '5. Trancoder', '6. NeaLive Origin'],
        ['HCM', '12h00 4K Synthetic', 'Synthetic 4K', 'Main: OK\n168: TEST_H264_A\nTEST_H265_A\n197: TEST_H264_B\nTEST_H265_B\n(BK): OK\n198: TEST_H264_A_BK\nTEST_H265_A_BK', 'CHANNEL_A\nCHANNEL_B'],
      ],
    }],
  }, { selectedMonth: 12, selectedYear: 2026, sourceId: 'multi-titan' });
  const topology = generateTopology(result.events[0], '2026-12-05T00:00:00Z');
  const titans = topology.nodes.filter((node) => node.label.startsWith('TITAN'));
  assert.deepEqual(titans.map((node) => node.label), ['TITAN 168', 'TITAN 197', 'TITAN 198']);
  assert.equal(titans[0].jobIds.length, 2);
  assert.equal(titans[2].branch, 'backup');
  const nea = topology.nodes.find((node) => node.label === 'NEA-Live');
  assert.equal(nea.jobIds.length, 2);
});

test('Business: lifecycle metadata excludes ended and deleted from rotation input', () => {
  const health = [
    { eventId: 'event-1', health: 'healthy', alarmIds: [], evaluatedAt: '' },
    { eventId: 'event-2', health: 'healthy', alarmIds: [], evaluatedAt: '' },
  ];
  const eligible = health.filter((item) => item.eventId !== 'event-2');
  const decision = rotateEvents(eligible, [], {
    selectedEventId: 'event-1',
    paused: false,
    lastAdvancedAt: 0,
    acknowledgedAlarmIds: new Set(),
  }, 11_000);
  assert.equal(decision.eventId, 'event-1');
  assert.equal(decision.reason, 'interval');
});

test('Business: auto rotation advances through multiple active events without repeating immediately', () => {
  const events = [
    { eventId: 'event-1', health: 'warning', alarmIds: [] , evaluatedAt: '2026-05-01T00:00:00Z' },
    { eventId: 'event-2', health: 'healthy', alarmIds: [], evaluatedAt: '2026-05-01T00:00:00Z' },
    { eventId: 'event-3', health: 'critical', alarmIds: [], evaluatedAt: '2026-05-01T00:00:00Z' },
  ];
  let state = { selectedEventId: 'event-1', paused: false, lastAdvancedAt: 0, acknowledgedAlarmIds: new Set() };
  const sequence = [];
  for (let cycle = 1; cycle <= 3; cycle += 1) {
    const next = rotateEvents(events, [], state, cycle * 10_000);
    sequence.push(next.eventId);
    state = { ...state, selectedEventId: next.eventId, lastAdvancedAt: cycle * 10_000 };
  }
  assert.deepEqual(sequence, ['event-2', 'event-3', 'event-1']);
});

test('Business: daily alarms retain shared-device associations until the last eligible event ends', () => {
  const events = ['event-1', 'event-2', 'event-3'].map((id, index) => ({
    id, title: `Event ${index + 1}`, checklistDate: '2026-05-01',
  }));
  const topologies = events.map((event) => ({
    eventId: event.id,
    nodes: [{ deviceId: 'shared-device', jobIds: [`job-${event.id}`] }],
  }));
  const monitoring = new Map([['shared-device', {
    deviceId: 'shared-device',
    capabilities: {
      alarms: {
        freshness: 'fresh',
        lastSuccessAt: '2026-05-01T00:00:00Z',
        observedAt: '2026-05-01T00:00:00Z',
        observation: { alarms: [{ id: 'alarm-a', severity: 'warning', message: 'Signal warning', observedAt: '2026-05-01T00:00:00Z' }] },
      },
    },
  }]]);
  const inventory = [{ id: 'shared-device', displayName: 'Shared Device', site: 'HCM' }];
  const active = {};
  assert.equal(aggregateDailyAlarms({ monitoring, inventory, events, topologies, monitoringDate: '2026-05-01', lifecycle: active })[0].relatedEvents.length, 3);
  assert.equal(aggregateDailyAlarms({ monitoring, inventory, events, topologies, monitoringDate: '2026-05-01', lifecycle: { 'event-1': { status: 'ended' } } })[0].relatedEvents.length, 2);
  assert.equal(aggregateDailyAlarms({ monitoring, inventory, events, topologies, monitoringDate: '2026-05-01', lifecycle: {
    'event-1': { status: 'ended' }, 'event-2': { status: 'deleted' }, 'event-3': { status: 'ended' },
  } }).length, 0);
  assert.equal(aggregateDailyAlarms({ monitoring, inventory, events, topologies, monitoringDate: '2026-05-01', lifecycle: {
    'event-1': { status: 'ended' }, 'event-2': { status: 'active' }, 'event-3': { status: 'ended' },
  } })[0].relatedEvents[0].id, 'event-2');
});

test('Business: daily alarms keep distinct alarm identities and omit cleared or missing observations', () => {
  const events = [{ id: 'event-1', title: 'Event', checklistDate: '2026-05-01' }];
  const topologies = [{ eventId: 'event-1', nodes: [{ deviceId: 'device-1' }] }];
  const inventory = [{ id: 'device-1', displayName: 'Device', site: 'HN' }];
  const makeState = (alarms, freshness = 'fresh', success = true) => new Map([['device-1', {
    deviceId: 'device-1',
    capabilities: { alarms: {
      freshness,
      lastSuccessAt: success ? '2026-05-01T00:00:00Z' : null,
      observedAt: '2026-05-01T00:00:00Z',
      observation: alarms === null ? undefined : { alarms },
    } },
  }]]);
  const duplicate = [
    { id: 'a', severity: 'warning', message: 'A' },
    { id: 'b', severity: 'critical', message: 'B' },
  ];
  assert.equal(aggregateDailyAlarms({ monitoring: makeState(duplicate), inventory, events, topologies, monitoringDate: '2026-05-01', lifecycle: {} }).length, 2);
  assert.equal(aggregateDailyAlarms({ monitoring: makeState([]), inventory, events, topologies, monitoringDate: '2026-05-01', lifecycle: {} }).length, 0);
  assert.equal(aggregateDailyAlarms({ monitoring: makeState(null, 'stale', false), inventory, events, topologies, monitoringDate: '2026-05-01', lifecycle: {} }).length, 0);
  assert.equal(aggregateDailyAlarms({ monitoring: makeState(duplicate, 'stale'), inventory, events, topologies, monitoringDate: '2026-05-01', lifecycle: {} }).every((alarm) => alarm.freshness === 'stale'), true);
});
