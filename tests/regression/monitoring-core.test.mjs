import assert from 'node:assert/strict';
import test from 'node:test';
import { syntheticInventory } from '../../src/modules/device-inventory/adapters/synthetic-inventory.ts';
import { buildMonitoringPolicies } from '../../src/modules/monitoring-core/application/policy.ts';
import { MonitoringStateCache } from '../../src/modules/monitoring-core/application/state-cache.ts';
import { normalizeObservation, inferWorkload } from '../../src/modules/monitoring-core/application/normalization.ts';
import { PollingScheduler } from '../../src/modules/monitoring-core/application/scheduler.ts';
import { FakeMonitoringProvider } from '../../src/modules/monitoring-core/adapters/fake-provider.ts';
import { mergeMonitoringResponse, physicalMonitoringProjection, presentMetric } from '../../src/modules/monitoring-core/application/presentation.ts';
import { titanLiveConfiguration } from '../../src/modules/monitoring-core/adapters/titan-live/configuration.ts';
import { normalizeTitanObservation } from '../../src/modules/monitoring-core/adapters/titan-live/normalization.ts';
import { TitanLiveHttpTransport } from '../../src/modules/monitoring-core/adapters/titan-live/transport.ts';
import { z } from 'zod';

const inventory = syntheticInventory().devices;
const nowIso = '2026-12-07T10:00:00.000Z';

function observation(deviceId, overrides = {}) {
  return {
    deviceId,
    providerId: 'fake',
    capability: 'resources',
    observedAt: nowIso,
    receivedAt: nowIso,
    reachability: 'unknown',
    health: 'unknown',
    workload: 'unknown',
    capabilityState: 'unknown',
    ...overrides,
  };
}

function schedulerOptions(overrides = {}) {
  return {
    now: () => Date.parse(nowIso),
    concurrency: 2,
    timeoutMs: 20,
    maxRetries: 2,
    baseBackoffMs: 10,
    maxBackoffMs: 50,
    jitter: () => 0,
    ...overrides,
  };
}

test('Business: monitoring policy creates 31 continuous and 20 event-driven inventory devices', () => {
  const policies = buildMonitoringPolicies(inventory, []);
  assert.equal(policies.filter((policy) => policy.mode === 'continuous').length, 31);
  assert.equal(policies.filter((policy) => policy.site === 'HCM' && policy.mode === 'not-monitored').length, 20);
  const noInactive = policies.filter((policy) => policy.mode !== 'not-monitored');
  assert.equal(noInactive.some((policy) => policy.deviceId.includes('kumo') || policy.deviceId.includes('pilot')), false);
});

test('Business: policy deduplicates shared devices across active Events', () => {
  const deviceId = 'hcm-transcoder-170';
  const policies = buildMonitoringPolicies(inventory, [
    { deviceId, eventId: 'event-a', status: 'active' },
    { deviceId, eventId: 'event-b', status: 'active' },
    { deviceId, eventId: 'event-c', status: 'ended' },
  ]);
  const policy = policies.find((item) => item.deviceId === deviceId);
  assert.equal(policy.mode, 'event-driven');
  assert.deepEqual(policy.activeEventIds, ['event-a', 'event-b']);
});

test('Business: shared event-driven device stays monitored after one Event ends', () => {
  const deviceId = 'hcm-transcoder-170';
  const active = buildMonitoringPolicies(inventory, [
    { deviceId, eventId: 'event-a', status: 'ended' },
    { deviceId, eventId: 'event-b', status: 'active' },
  ]).find((policy) => policy.deviceId === deviceId);
  assert.equal(active.mode, 'event-driven');
});

test('Business: invalid resolution and logical categories are not policy tasks', () => {
  const restricted = inventory.filter((device) => !['kumo', 'logical-group', 'ambiguous'].some((token) => device.id.includes(token)));
  const policies = buildMonitoringPolicies(restricted, [
    { deviceId: 'unresolved-device', eventId: 'event-a', status: 'active' },
    { deviceId: 'logical-group', eventId: 'event-a', status: 'active' },
  ]);
  assert.equal(policies.some((policy) => policy.deviceId === 'unresolved-device'), false);
  assert.equal(policies.some((policy) => policy.deviceId === 'logical-group'), false);
});

test('Business: scheduler is single-flight and bounded by concurrency', async () => {
  let active = 0;
  let maximum = 0;
  let calls = 0;
  const provider = new FakeMonitoringProvider('fake', async ({ deviceId, capability }) => {
    calls += 1;
    active += 1;
    maximum = Math.max(maximum, active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active -= 1;
    return observation(deviceId, { capability });
  });
  const scheduler = new PollingScheduler(new Map([['fake', provider]]), new MonitoringStateCache(), schedulerOptions({ concurrency: 2 }));
  scheduler.configure([1, 2, 3, 4].map((index) => ({
    deviceId: `device-${index}`,
    providerId: 'fake',
    site: 'HN',
    mode: 'continuous',
    activeEventIds: [],
    capabilities: ['reachability'],
    intervalsMs: { reachability: 60_000 },
  })));
  await scheduler.tick();
  await scheduler.tick();
  assert.equal(calls, 4);
  assert.equal(maximum <= 2, true);
});

test('Business: scheduler timeout aborts request and records timeout without zero metrics', async () => {
  const provider = new FakeMonitoringProvider('fake', async ({ deviceId, signal }) =>
    await new Promise((resolve) => {
      signal.addEventListener('abort', () => resolve(observation(deviceId)));
    }),
  );
  const cache = new MonitoringStateCache();
  const scheduler = new PollingScheduler(new Map([['fake', provider]]), cache, schedulerOptions({ timeoutMs: 5 }));
  scheduler.configure([{
    deviceId: 'device-1', providerId: 'fake', site: 'HN', mode: 'continuous',
    activeEventIds: [], capabilities: ['resources'], intervalsMs: { resources: 60_000 },
  }]);
  await scheduler.tick();
  const entry = cache.state('device-1').latestByCapability.resources;
  assert.equal(entry.errorKind, 'timeout');
  assert.equal(entry.observation.metrics, undefined);
});

test('Business: cache retains latest successful observation and rejects older update', () => {
  const cache = new MonitoringStateCache();
  const newer = observation('device-1', { observedAt: '2026-12-07T10:00:00Z', receivedAt: '2026-12-07T10:00:01Z', metrics: { cpu: { utilizationPercent: 42, observedAt: '2026-12-07T10:00:00Z', source: 'fake', dataQuality: 'verified' } } });
  const older = observation('device-1', { observedAt: '2026-12-07T09:59:00Z', receivedAt: '2026-12-07T10:00:02Z' });
  cache.recordSuccess(newer);
  assert.equal(cache.recordSuccess(older), false);
  assert.equal(cache.state('device-1').latestByCapability.resources.observation.metrics.cpu.utilizationPercent, 42);
});

test('Business: cache transitions fresh stale and no-data without zero fallback', () => {
  const cache = new MonitoringStateCache();
  cache.recordAttempt('missing', 'resources', nowIso);
  cache.markFreshness(Date.parse(nowIso) + 100, () => 50);
  assert.equal(cache.state('missing').freshness, 'no-data');
  cache.recordSuccess(observation('device-1'));
  cache.markFreshness(Date.parse(nowIso) + 100, () => 50);
  assert.equal(cache.state('device-1').freshness, 'stale');
});

test('Business: missing CPU/RAM remain unknown and HTTP success is not healthy', () => {
  const normalized = normalizeObservation(observation('device-1', { metrics: {} }));
  assert.equal(normalized.metrics.cpu, null);
  assert.equal(normalized.metrics.memory, null);
  assert.equal(normalized.health, 'unknown');
  assert.equal(inferWorkload(normalized), 'unknown');
});

test('Business: unsupported capability and idle workload are not unhealthy or unreachable', () => {
  const normalized = normalizeObservation(observation('device-1', {
    capabilityState: 'unsupported',
    health: undefined,
    workload: 'idle',
    reachability: 'reachable',
  }));
  assert.equal(normalized.health, 'unknown');
  assert.equal(normalized.workload, 'idle');
  assert.equal(normalized.reachability, 'reachable');
});

test('Business: provider auth/network failure never changes other observations to unreachable', () => {
  const cache = new MonitoringStateCache();
  cache.recordSuccess(observation('device-1', { reachability: 'reachable', capability: 'reachability' }));
  cache.recordFailure('device-1', 'resources', '2026-12-07T10:00:01Z', 'auth', 'PROVIDER_AUTH_ERROR');
  assert.equal(cache.state('device-1').reachability, 'reachable');
  assert.equal(cache.state('device-1').latestByCapability.resources.errorKind, 'auth');
});

test('Business: scheduler exposes graceful stop', async () => {
  const scheduler = new PollingScheduler(new Map(), new MonitoringStateCache(), schedulerOptions());
  scheduler.start();
  scheduler.stop();
  scheduler.stop();
  assert.equal(true, true);
});

test('Business: API-safe projection omits raw payload and provider credentials', () => {
  const cache = new MonitoringStateCache();
  cache.recordSuccess(observation('device-1', {
    providerId: 'provider',
    metrics: { workload: { runningJobCount: null, totalJobCount: null, codec: null, inputResolution: null, outputResolution: null, outputCount: null } },
  }));
  const text = JSON.stringify(cache.projection());
  assert.doesNotMatch(text, /authorization|apiKey|rawPayload|credential/i);
});

test('Business: monitoring presentation preserves last valid state and missing metrics stay dash', () => {
  const previous = new Map([['device-1', { deviceId: 'device-1', reachability: 'reachable' }]]);
  const merged = mergeMonitoringResponse(previous, [{ deviceId: 'device-2', reachability: 'unknown' }]);
  assert.equal(merged.get('device-1').reachability, 'reachable');
  assert.equal(presentMetric(null, '%'), '—');
  assert.equal(presentMetric(0, '%'), '0%');
});

test('Business: logical and physical-only nodes never inherit monitoring state', () => {
  const map = new Map([['nea:1', { deviceId: 'nea:1', health: 'healthy' }], ['kumo:1', { deviceId: 'kumo:1', health: 'healthy' }]]);
  assert.equal(physicalMonitoringProjection('nea:1', 'logical-group', map), undefined);
  assert.equal(physicalMonitoringProjection('kumo:1', 'physical-only', map), undefined);
  assert.equal(physicalMonitoringProjection('physical:1', 'resolved', map), undefined);
});

test('Business: TITAN Live configuration is disabled by default and allowlist is strict', () => {
  assert.equal(titanLiveConfiguration({}).configured, false);
  const base = {
    HEADEND_MONITORING_REAL_POLLING_ENABLED: '1',
    HEADEND_TITAN_LIVE_BASE_URL: 'https://example.invalid',
    HEADEND_TITAN_LIVE_USERNAME: 'test-user',
    HEADEND_TITAN_LIVE_PASSWORD: 'redacted',
  };
  assert.equal(titanLiveConfiguration({ ...base, HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS: 'hn-transcoder-191' }).configured, true);
  assert.equal(titanLiveConfiguration({ ...base, HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS: 'hn-transcoder-191' }, '192.0.2.10').configured, false);
  assert.equal(titanLiveConfiguration({ ...base, HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS: 'hn-transcoder-191,another-device' }).configured, false);
  assert.equal(titanLiveConfiguration({ ...base, HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS: 'hn-transcoder-191', HEADEND_TITAN_LIVE_TLS_VERIFY: '0' }).configured, false);
});

test('Business: TITAN Live transport handles auth, schema and endpoint errors without exposing credentials', async () => {
  const device = {
    deviceId: 'hn-transcoder-191',
    baseUrl: 'https://example.invalid',
    username: 'private-user',
    password: 'private-password',
    timeoutMs: 10_000,
  };
  const schema = z.object({ value: z.number() });
  await assert.rejects(
    new TitanLiveHttpTransport(device, async () => new Response('', { status: 401 })).get('/test', schema),
    (error) => error.message === 'PROVIDER_AUTH_ERROR' && !error.message.includes('private-user'),
  );
  await assert.rejects(
    new TitanLiveHttpTransport(device, async () => new Response('{bad', { status: 200, headers: { 'content-type': 'application/json' } })).get('/test', schema),
    (error) => error.message === 'PROVIDER_SCHEMA_ERROR',
  );
  await assert.rejects(
    new TitanLiveHttpTransport(device, async () => new Response('', { status: 404 })).get('/test', schema),
    (error) => error.message === 'PROVIDER_ENDPOINT_UNSUPPORTED',
  );
});

test('Business: TITAN Live normalization preserves missing metrics and configured versus running jobs', () => {
  const normalized = normalizeTitanObservation('resources', {
    deviceId: 'hn-transcoder-191',
    observedAt: nowIso,
    cpu: {},
    memory: {},
  });
  assert.equal(normalized.metrics.cpu, null);
  assert.equal(normalized.metrics.memory, null);
  const jobs = normalizeTitanObservation('jobs', {
    deviceId: 'hn-transcoder-191',
    observedAt: nowIso,
    services: [{ UID: 'service-1', Name: 'Configured service' }],
    states: [{ UID: 'service-1', ServiceState: { State: 'Stopped' } }],
    monitoring: [{ UID: 'service-1', Name: 'Configured service', Monitoring: 'Offline' }],
  });
  assert.equal(jobs.jobs[0].state, 'idle');
  assert.equal(jobs.workload, 'idle');
  assert.equal(jobs.metrics.workload.runningJobCount, 0);
});

test('Business: TITAN Live normalization keeps unverified alarm severity and input state conservative', () => {
  const alarms = normalizeTitanObservation('alarms', {
    deviceId: 'hn-transcoder-191',
    observedAt: nowIso,
    alarmCount: 1,
    alarms: [{
      UID: 'alarm-1',
      Type: 'log',
      Dates: { Start: nowIso },
      Name: 'Synthetic alarm',
      Description: '',
    }],
  });
  assert.equal(alarms.alarms[0].severity, 'warning');
  const inputOutput = normalizeTitanObservation('input-output', {
    deviceId: 'hn-transcoder-191',
    observedAt: nowIso,
    states: [{ UID: 'service-1', ServiceState: { MainInputStatus: [99], MainOutputStatus: [[99]] } }],
  });
  assert.equal(inputOutput.health, 'unknown');
});
