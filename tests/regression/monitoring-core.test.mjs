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
import { validatedConcurrency } from '../../src/modules/monitoring-core/adapters/titan-live/configuration.ts';
import { normalizeTitanObservation } from '../../src/modules/monitoring-core/adapters/titan-live/normalization.ts';
import { TitanLiveHttpTransport } from '../../src/modules/monitoring-core/adapters/titan-live/transport.ts';
import { parseTitanLiveMonitoringConfiguration } from '../../src/modules/monitoring-core/adapters/titan-live/multi-device-configuration.ts';
import { HttpRequestBudget } from '../../src/modules/monitoring-core/adapters/titan-live/http-budget.ts';
import { titanAlarmCountSchema, titanServiceStatesSchema } from '../../src/modules/monitoring-core/adapters/titan-live/validators.ts';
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
    stagger: false,
    ...overrides,
  };
}

test('Business: monitoring policy creates 36 continuous and 20 event-driven inventory devices', () => {
  const policies = buildMonitoringPolicies(inventory, []);
  assert.equal(policies.filter((policy) => policy.mode === 'continuous').length, 36);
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
    HEADEND_TITAN_LIVE_ROLE: 'Monitoring',
    HEADEND_TITAN_LIVE_REAL_MONITORING_APPROVED: '1',
    HEADEND_TITAN_LIVE_TLS_VERIFY: '1',
    HEADEND_TITAN_LIVE_ALLOW_INSECURE_HTTP: '0',
    HEADEND_MONITORING_CONCURRENCY: '1',
  };
  assert.equal(titanLiveConfiguration({ ...base, HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS: 'hn-transcoder-191' }).configured, true);
  assert.equal(titanLiveConfiguration({ ...base, HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS: 'hn-transcoder-191' }, '192.0.2.10').configured, false);
  assert.equal(titanLiveConfiguration({ ...base, HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS: 'hn-transcoder-191' }, '192.0.2.10').reason, 'base-url-host-mismatch');
  assert.equal(titanLiveConfiguration({ ...base, HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS: 'hn-transcoder-191,another-device' }).configured, false);
  assert.equal(titanLiveConfiguration({ ...base, HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS: 'hn-transcoder-191', HEADEND_TITAN_LIVE_TLS_VERIFY: '0' }).configured, false);
  assert.equal(titanLiveConfiguration({ ...base, HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS: 'hn-transcoder-191', HEADEND_TITAN_LIVE_REAL_MONITORING_APPROVED: '0' }).configured, false);
  assert.equal(titanLiveConfiguration({ ...base, HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS: 'hn-transcoder-191', HEADEND_MONITORING_CONCURRENCY: '2' }).configured, false);
  assert.equal(titanLiveConfiguration({ ...base, HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS: 'hn-transcoder-191', HEADEND_TITAN_LIVE_ROLE: 'Operator' }).configured, false);
  assert.equal(titanLiveConfiguration({ ...base, HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS: 'hn-transcoder-191', HEADEND_TITAN_LIVE_BASE_URL: 'http://example.invalid/api/v1/system/information' }).configured, false);
  assert.equal(titanLiveConfiguration({ ...base, HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS: 'hn-transcoder-191', HEADEND_TITAN_LIVE_BASE_URL: 'http://example.invalid' }).reason, 'tls-policy-invalid');
  assert.equal(titanLiveConfiguration({ ...base, HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS: 'hn-transcoder-191', HEADEND_TITAN_LIVE_BASE_URL: 'http://example.invalid', HEADEND_TITAN_LIVE_ALLOW_INSECURE_HTTP: '1' }).configured, true);
  assert.equal(titanLiveConfiguration({ ...base, HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS: 'hn-transcoder-191', HEADEND_TITAN_LIVE_REAL_MONITORING_APPROVED: '0' }).reason, 'approval-missing');
});

test('Business: multi-device concurrency requires explicit bounded approval', () => {
  for (const value of ['1', '4', '8', '12', '16']) {
    assert.equal(validatedConcurrency({
      HEADEND_MONITORING_CONCURRENCY: value,
      HEADEND_TITAN_LIVE_HTTP_CONCURRENCY: value,
      HEADEND_TITAN_LIVE_MULTI_DEVICE_ROLLOUT_APPROVED: value === '1' ? '0' : '1',
    }).reason, null);
  }
  assert.equal(validatedConcurrency({
    HEADEND_MONITORING_CONCURRENCY: '12',
    HEADEND_TITAN_LIVE_HTTP_CONCURRENCY: '12',
  }).reason, 'approval-missing');
  assert.equal(validatedConcurrency({
    HEADEND_MONITORING_CONCURRENCY: '10',
    HEADEND_TITAN_LIVE_HTTP_CONCURRENCY: '8',
    HEADEND_TITAN_LIVE_MULTI_DEVICE_ROLLOUT_APPROVED: '1',
  }).reason, 'limit-invalid');
  assert.equal(validatedConcurrency({
    HEADEND_MONITORING_CONCURRENCY: '8',
    HEADEND_TITAN_LIVE_HTTP_CONCURRENCY: '12',
    HEADEND_TITAN_LIVE_MULTI_DEVICE_ROLLOUT_APPROVED: '1',
  }).reason, 'http-exceeds-task');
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
    (error) => error.message === 'PROVIDER_HTTP_401_AUTH' && !error.message.includes('private-user'),
  );
  await assert.rejects(
    new TitanLiveHttpTransport(device, async () => new Response('{bad', { status: 200, headers: { 'content-type': 'application/json' } })).get('/test', schema),
    (error) => error.message === 'PROVIDER_SCHEMA_ERROR',
  );
  await assert.rejects(
    new TitanLiveHttpTransport(device, async () => new Response('', { status: 404 })).get('/test', schema),
    (error) => error.message === 'PROVIDER_HTTP_404_ENDPOINT_UNSUPPORTED',
  );
});

test('Business: multi-device registration validates each approved inventory identity independently', () => {
  const titan = syntheticInventory().devices
    .filter((device) => device.productFamily === 'TITAN Live')
    .map((device) => ({ ...device, monitoringProvider: 'titan-live' }));
  for (const count of [1, 5, 10, 20, 40]) {
    const selected = titan.slice(0, count);
    const environment = Object.fromEntries(selected.flatMap((_device, index) => [
      [`TITAN_USER_${index}`, `user-${index}`],
      [`TITAN_PASS_${index}`, `synthetic-${index}`],
    ]));
    const registration = parseTitanLiveMonitoringConfiguration(`\uFEFF${JSON.stringify({
      schemaVersion: 1,
      defaults: { timeoutMs: 10_000, tlsVerify: true, role: 'Monitoring' },
      devices: selected.map((device, index) => ({
        deviceId: device.id,
        approved: true,
        enabled: true,
        allowInsecureHttp: true,
        credentialRef: { username: `TITAN_USER_${index}`, password: `TITAN_PASS_${index}` },
      })),
    })}`, selected, environment);
    assert.equal(registration.devices.length, count);
    assert.equal(registration.rejected.length, 0);
  }
});

test('Business: legacy pilot-hn TITAN inventory is accepted by multi-device registration', () => {
  const source = syntheticInventory().devices.find((device) =>
    device.id === 'hn-transcoder-191'
    && device.productFamily === 'TITAN Live',
  );
  const inventoryDevice = { ...source, monitoringProvider: 'pilot-hn' };
  const registration = parseTitanLiveMonitoringConfiguration(JSON.stringify({
    schemaVersion: 1,
    defaults: { role: 'Monitoring', tlsVerify: true, timeoutMs: 10_000 },
    devices: [{
      deviceId: inventoryDevice.id,
      approved: true,
      enabled: true,
      allowInsecureHttp: true,
      credentialRef: { username: 'PILOT_USERNAME', password: 'PILOT_PASSWORD' },
    }],
  }), [inventoryDevice], {
    PILOT_USERNAME: 'Monitoring',
    PILOT_PASSWORD: 'synthetic',
  });
  assert.equal(registration.devices.length, 1);
  assert.equal(registration.rejected.length, 0);
});

test('Business: multi-device registration reports provider mismatch without credentials', () => {
  const source = syntheticInventory().devices.find((device) => device.productFamily === 'TITAN Live');
  const device = { ...source, monitoringProvider: 'nea-live' };
  const registration = parseTitanLiveMonitoringConfiguration(JSON.stringify({
    schemaVersion: 1,
    devices: [{
      deviceId: device.id,
      approved: true,
      enabled: true,
      allowInsecureHttp: true,
      credentialRef: { username: 'VALID_USER', password: 'VALID_PASS' },
    }],
  }), [device], { VALID_USER: 'Monitoring', VALID_PASS: 'synthetic' });
  assert.equal(registration.devices.length, 0);
  assert.equal(registration.rejected[0].reason, 'inventory-provider-unsupported:nea-live');
  assert.doesNotMatch(JSON.stringify(registration), /VALID_PASS|synthetic/);
});

test('Business: multi-device registration isolates duplicate, unapproved and invalid credentials', () => {
  const devices = syntheticInventory().devices
    .filter((device) => device.productFamily === 'TITAN Live')
    .slice(0, 3)
    .map((device) => ({ ...device, monitoringProvider: 'titan-live' }));
  const document = {
    schemaVersion: 1,
    devices: [
      { deviceId: devices[0].id, approved: true, enabled: true, credentialRef: { username: 'MISSING_USER', password: 'MISSING_PASS' } },
      { deviceId: devices[1].id, approved: true, enabled: true, allowInsecureHttp: true, credentialRef: { username: 'VALID_USER', password: 'VALID_PASS' } },
      { deviceId: devices[1].id, approved: true, enabled: true, credentialRef: { username: 'VALID_USER', password: 'VALID_PASS' } },
      { deviceId: devices[2].id, approved: false, enabled: true, credentialRef: { username: 'VALID_USER', password: 'VALID_PASS' } },
    ],
  };
  const registration = parseTitanLiveMonitoringConfiguration(JSON.stringify(document), devices, {
    VALID_USER: 'Monitoring', VALID_PASS: 'synthetic',
  });
  assert.equal(registration.devices.length, 1);
  assert.deepEqual(registration.rejected.map((item) => item.reason), [
    'credential-reference-missing', 'duplicate-device-id', 'not-approved',
  ]);
});

test('Business: multi-device registration rejects unapproved internal HTTP transport', () => {
  const sourceDevice = syntheticInventory().devices.find((item) => item.productFamily === 'TITAN Live');
  const device = { ...sourceDevice, monitoringProvider: 'titan-live' };
  const registration = parseTitanLiveMonitoringConfiguration(JSON.stringify({
    schemaVersion: 1,
    devices: [{
      deviceId: device.id,
      approved: true,
      enabled: true,
      credentialRef: { username: 'VALID_USER', password: 'VALID_PASS' },
    }],
  }), [device], { VALID_USER: 'Monitoring', VALID_PASS: 'synthetic' });
  assert.equal(registration.devices.length, 0);
  assert.equal(registration.rejected[0].reason, 'insecure-http-not-approved');
});

test('Business: HTTP request budget bounds parallel transport requests globally', async () => {
  const budget = new HttpRequestBudget(3);
  let active = 0;
  let peak = 0;
  const results = await Promise.all(Array.from({ length: 10 }, () => budget.run(async () => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 2));
    active -= 1;
    return true;
  })));
  assert.equal(results.length, 10);
  assert.equal(peak, 3);
  assert.equal(budget.diagnostics().peak, 3);
  assert.equal(budget.diagnostics().completed, 10);
  assert.equal(typeof budget.diagnostics().lastActiveAt, 'string');
});

test('Business: priority aging eventually runs overdue resources before repeated P0 work', async () => {
  const order = [];
  let now = Date.parse(nowIso);
  const provider = new FakeMonitoringProvider('fake', async ({ capability }) => {
    order.push(capability);
    return observation('device-1', { capability });
  }, ['reachability', 'jobs', 'resources', 'identity']);
  const scheduler = new PollingScheduler(new Map([['fake', provider]]), new MonitoringStateCache(), schedulerOptions({
    now: () => now,
    concurrency: 1,
  }));
  scheduler.configure([{
    deviceId: 'device-1', providerId: 'fake', site: 'HN', mode: 'continuous', activeEventIds: [],
    capabilities: ['identity', 'resources', 'jobs', 'reachability'],
    intervalsMs: { identity: 86_400_000, resources: 8_000, jobs: 3_000, reachability: 3_000 },
  }]);
  for (let index = 0; index < 8; index += 1) {
    await scheduler.tick();
    now += 2_000;
  }
  assert.equal(order.includes('resources'), true);
  assert.equal(order.includes('identity'), true);
});

test('Business: Stage A dispatches distinct devices and refills completed worker slots', async () => {
  const releases = [];
  let slowReleased = false;
  const provider = new FakeMonitoringProvider('fake', async ({ deviceId, capability }) => {
    if (deviceId === 'slow' && capability === 'jobs') {
      await new Promise((resolve) => setTimeout(resolve, 15));
      slowReleased = true;
    } else {
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
    releases.push(deviceId);
    return observation(deviceId, { capability });
  }, ['jobs', 'resources']);
  const scheduler = new PollingScheduler(new Map([['fake', provider]]), new MonitoringStateCache(), schedulerOptions({ concurrency: 2 }));
  scheduler.configure(['slow', 'fast-1', 'fast-2'].map((deviceId) => ({
    deviceId, providerId: 'fake', site: 'HN', mode: 'continuous', activeEventIds: [],
    capabilities: ['jobs', 'resources'],
    intervalsMs: { jobs: 60_000, resources: 60_000 },
  })));
  const started = Date.now();
  await scheduler.tick();
  assert.equal(slowReleased, true);
  assert.equal(new Set(releases).size, 3);
  assert.equal(Date.now() - started < 80, true);
  assert.equal(scheduler.schedulerDiagnostics().dispatchNoopCount, 0);
});

test('Business: Stage B bootstrap identity competes independently of 24-hour interval', async () => {
  const calls = [];
  const provider = new FakeMonitoringProvider('fake', async ({ deviceId, capability }) => {
    calls.push(capability);
    return observation(deviceId, { capability });
  }, ['identity', 'reachability', 'resources', 'jobs']);
  const scheduler = new PollingScheduler(new Map([['fake', provider]]), new MonitoringStateCache(), schedulerOptions({ concurrency: 1 }));
  scheduler.configure([{
    deviceId: 'device-1', providerId: 'fake', site: 'HN', mode: 'continuous', activeEventIds: [],
    capabilities: ['identity', 'reachability', 'resources', 'jobs'],
    intervalsMs: { identity: 86_400_000, reachability: 3_000, resources: 8_000, jobs: 3_000 },
  }]);
  await scheduler.tick();
  assert.equal(calls.includes('identity'), true);
  assert.equal(scheduler.schedulerDiagnostics().identityProgress.total, 1);
});

test('Business: scheduler stop aborts in-flight collection and provider replacement has no duplicate poll', async () => {
  let now = Date.parse(nowIso);
  let active = 0;
  let maximum = 0;
  const first = new FakeMonitoringProvider('fake', async ({ signal, deviceId, capability }) => {
    active += 1;
    maximum = Math.max(maximum, active);
    await new Promise((resolve) => signal.addEventListener('abort', resolve));
    active -= 1;
    return observation(deviceId, { capability });
  }, ['resources']);
  const secondCalls = [];
  const second = new FakeMonitoringProvider('fake', async ({ deviceId, capability }) => {
    secondCalls.push(deviceId);
    return observation(deviceId, { capability });
  }, ['resources']);
  const scheduler = new PollingScheduler(new Map([['fake', first]]), new MonitoringStateCache(), schedulerOptions({ now: () => now, timeoutMs: 1_000, concurrency: 4 }));
  const policy = {
    deviceId: 'device-1', providerId: 'fake', site: 'HN', mode: 'continuous', activeEventIds: [],
    capabilities: ['resources'], intervalsMs: { resources: 60_000 },
  };
  scheduler.configure([policy]);
  const running = scheduler.tick();
  await new Promise((resolve) => setTimeout(resolve, 2));
  scheduler.replaceProviders(new Map([['fake', second]]));
  scheduler.stop();
  await running;
  now += 120_000;
  scheduler.configure([policy]);
  await scheduler.tick();
  assert.equal(maximum, 1);
  assert.equal(secondCalls.length, 1);
});

test('Business: scheduler diagnostics persist across repeated reads', async () => {
  let calls = 0;
  const provider = new FakeMonitoringProvider('fake', async ({ deviceId, capability }) => {
    calls += 1;
    return observation(deviceId, { capability });
  }, ['resources']);
  const scheduler = new PollingScheduler(new Map([['fake', provider]]), new MonitoringStateCache(), schedulerOptions());
  scheduler.configure([{
    deviceId: 'device-1', providerId: 'fake', site: 'HN', mode: 'continuous', activeEventIds: [],
    capabilities: ['resources'], intervalsMs: { resources: 60_000 },
  }]);
  await scheduler.tick();
  const first = scheduler.schedulerDiagnostics();
  for (let index = 0; index < 10; index += 1) scheduler.diagnostics();
  const second = scheduler.schedulerDiagnostics();
  assert.equal(calls, 1);
  assert.equal(second.maximumActive, first.maximumActive);
  assert.equal(second.identityProgress.total, first.identityProgress.total);
});

test('Business: recovery resumes after temporary disruption without catch-up burst', async () => {
  let now = Date.parse(nowIso);
  let unavailable = true;
  let calls = 0;
  const provider = new FakeMonitoringProvider('fake', async ({ deviceId, capability }) => {
    calls += 1;
    if (unavailable) throw new Error('PROVIDER_NETWORK_ERROR');
    return observation(deviceId, { capability });
  }, ['jobs']);
  const scheduler = new PollingScheduler(new Map([['fake', provider]]), new MonitoringStateCache(), schedulerOptions({
    now: () => now, maxRetries: 1, baseBackoffMs: 100, maxBackoffMs: 100,
  }));
  scheduler.configure([{
    deviceId: 'device-1', providerId: 'fake', site: 'HN', mode: 'continuous', activeEventIds: [],
    capabilities: ['jobs'], intervalsMs: { jobs: 3_000 },
  }]);
  await scheduler.tick();
  now += 100;
  await scheduler.tick();
  unavailable = false;
  now += 3_000;
  await scheduler.tick();
  assert.equal(calls, 3);
  assert.equal(scheduler.diagnostics()[0].backoffActive, false);
});

test('Business: TITAN Live transport preserves username case and password bytes in Basic auth', async () => {
  const expected = `Basic ${Buffer.from('Monitoring:P@ss word!#$%').toString('base64')}`;
  const seen = [];
  const transport = new TitanLiveHttpTransport({
    deviceId: 'hn-transcoder-191',
    baseUrl: 'http://example.invalid',
    username: 'Monitoring',
    password: 'P@ss word!#$%',
    timeoutMs: 10_000,
  }, async (_url, options) => {
    seen.push(options.headers.Authorization);
    return new Response(JSON.stringify({ value: 1 }), { status: 200, headers: { 'content-type': 'application/json' } });
  });

  await transport.get('/test', z.object({ value: z.number() }));
  assert.equal(seen[0], expected);
  assert.notEqual(expected, `Basic ${Buffer.from('monitoring:P@ss word!#$%').toString('base64')}`);
});

test('Business: multi-device transports preserve independent addresses and credentials', async () => {
  const seen = [];
  const devices = ['device-a', 'device-b'].map((deviceId, index) => new TitanLiveHttpTransport({
    deviceId,
    baseUrl: `http://${deviceId}.example.invalid`,
    username: index === 0 ? 'Monitoring-A' : 'Monitoring-B',
    password: `synthetic-${index}`,
    timeoutMs: 1_000,
  }, async (url, options) => {
    seen.push({ url: String(url), authorization: options.headers.Authorization });
    return new Response(JSON.stringify({ value: 1 }), { status: 200, headers: { 'content-type': 'application/json' } });
  }));
  await Promise.all(devices.map((transport) => transport.get('/test', z.object({ value: z.number() }))));
  assert.equal(new Set(seen.map((item) => item.url)).size, 2);
  assert.equal(new Set(seen.map((item) => item.authorization)).size, 2);
});

test('Business: scheduler suspends provider tasks after authentication failure', async () => {
  let now = Date.parse(nowIso);
  const provider = new FakeMonitoringProvider('titan-live', async () => { throw new Error('PROVIDER_HTTP_401_AUTH'); }, ['resources']);
  const scheduler = new PollingScheduler(new Map([['titan-live', provider]]), new MonitoringStateCache(), schedulerOptions({
    now: () => now,
    maxBackoffMs: 60_000,
  }));
  scheduler.configure([
    { deviceId: 'device-1', providerId: 'titan-live', site: 'HN', mode: 'continuous', activeEventIds: [], capabilities: ['resources'], intervalsMs: { resources: 60_000 } },
    { deviceId: 'device-1', providerId: 'titan-live', site: 'HN', mode: 'continuous', activeEventIds: [], capabilities: ['resources'], intervalsMs: { resources: 60_000 } },
  ]);
  await scheduler.tick();
  const next = scheduler.diagnostics();
  now += 5_000;
  assert.equal(next.every((task) => Date.parse(task.nextRunAt) > now), true);
});

test('Business: authentication cooldown is scoped to the failing device', async () => {
  let now = Date.parse(nowIso);
  let corrected = false;
  const provider = new FakeMonitoringProvider('titan-live', async ({ deviceId }) => {
    if (deviceId === 'device-1' && !corrected) throw new Error('PROVIDER_HTTP_401_AUTH');
    return observation(deviceId, { capability: 'resources' });
  }, ['resources']);
  const scheduler = new PollingScheduler(new Map([['titan-live', provider]]), new MonitoringStateCache(), schedulerOptions({
    now: () => now,
    maxBackoffMs: 60_000,
  }));
  scheduler.configure(['device-1', 'device-2'].map((deviceId) => ({
    deviceId, providerId: 'titan-live', site: 'HN', mode: 'continuous',
    activeEventIds: [], capabilities: ['resources'], intervalsMs: { resources: 300_000 },
  })));
  await scheduler.tick();
  const blocked = scheduler.diagnostics();
  now += 5_000;
  assert.equal(Date.parse(blocked.find((task) => task.deviceId === 'device-1').nextRunAt) > now, true);
  assert.equal(
    Date.parse(blocked.find((task) => task.deviceId === 'device-1').nextRunAt)
      < Date.parse(blocked.find((task) => task.deviceId === 'device-2').nextRunAt),
    true,
  );
  corrected = true;
  now = Date.parse(blocked.find((task) => task.deviceId === 'device-1').nextRunAt) + 1;
  await scheduler.tick();
  assert.equal(scheduler.diagnostics().find((task) => task.deviceId === 'device-1').backoffActive, false);
});

test('Business: TITAN transport deduplicates concurrent endpoint requests and counts HTTP attempts', async () => {
  let requests = 0;
  const transport = new TitanLiveHttpTransport({
    deviceId: 'hn-transcoder-191',
    baseUrl: 'http://example.invalid',
    username: 'Monitoring',
    password: 'synthetic-only',
    timeoutMs: 10_000,
  }, async () => {
    requests += 1;
    await new Promise((resolve) => setTimeout(resolve, 2));
    return new Response(JSON.stringify({ value: 1 }), { status: 200, headers: { 'content-type': 'application/json' } });
  });
  const schema = z.object({ value: z.number() });
  const results = await Promise.all([transport.get('/shared', schema), transport.get('/shared', schema)]);
  assert.deepEqual(results, [{ value: 1 }, { value: 1 }]);
  assert.equal(requests, 1);
  assert.equal(transport.requestCount(), 1);
});

test('Business: TITAN alarm count accepts documented integer and verified object wrappers conservatively', () => {
  assert.equal(titanAlarmCountSchema.parse(3), 3);
  assert.equal(titanAlarmCountSchema.parse({ NbOpened: 2 }), 2);
  assert.equal(titanAlarmCountSchema.parse({ OpenedNumber: 1 }), 1);
  assert.equal(titanAlarmCountSchema.safeParse({ Value: 1 }).success, false);
});

test('Business: scheduler keeps planned tasks separate from allowlisted executable tasks', async () => {
  const provider = new FakeMonitoringProvider('titan-live', async ({ deviceId, capability }) => observation(deviceId, { capability }), ['resources']);
  const scheduler = new PollingScheduler(new Map([['titan-live', provider]]), new MonitoringStateCache(), schedulerOptions());
  const policies = [1, 2, 3].map((index) => ({
    deviceId: `device-${index}`,
    providerId: index === 1 ? 'titan-live' : 'pilot-hn',
    site: 'HN',
    mode: 'continuous',
    activeEventIds: [],
    capabilities: ['resources', 'alarms'],
    intervalsMs: { resources: 60_000, alarms: 60_000 },
  }));
  scheduler.configure(policies);
  assert.equal(scheduler.plannedTasks(), 6);
  assert.equal(scheduler.taskCount(), 1);
  assert.equal(scheduler.skippedTaskSummary()['provider-unavailable'], 4);
  assert.equal(scheduler.skippedTaskSummary()['capability-unsupported'], 1);
  await scheduler.tick();
  assert.equal(scheduler.diagnostics()[0].active, false);
});

test('Business: final polling policy skips deep monitoring while jobs are idle or unknown', async () => {
  const calls = [];
  const provider = new FakeMonitoringProvider('titan-live', async ({ deviceId, capability }) => {
    calls.push(capability);
    return observation(deviceId, {
      capability,
      workload: capability === 'jobs' ? 'idle' : 'unknown',
    });
  }, ['jobs', 'input-output', 'alarms']);
  const scheduler = new PollingScheduler(new Map([['titan-live', provider]]), new MonitoringStateCache(), schedulerOptions());
  scheduler.configure([{
    deviceId: 'device-1', providerId: 'titan-live', site: 'HN', mode: 'continuous',
    activeEventIds: [], capabilities: ['jobs', 'input-output', 'alarms'],
    intervalsMs: { jobs: 3_000, 'input-output': 3_000, alarms: 3_000 },
  }]);
  await scheduler.tick();
  await scheduler.tick();
  assert.deepEqual(calls, ['jobs']);
  const diagnostics = scheduler.diagnostics();
  assert.equal(diagnostics.find((item) => item.capability === 'input-output').skippedCount, 1);
  assert.equal(diagnostics.find((item) => item.capability === 'alarms').skippedCount, 1);
});

test('Business: idle to active transition schedules conditional monitoring immediately', async () => {
  let now = Date.parse(nowIso);
  const cache = new MonitoringStateCache();
  const calls = [];
  const provider = new FakeMonitoringProvider('fake', async ({ deviceId, capability }) => {
    calls.push(capability);
    return observation(deviceId, { capability, workload: capability === 'jobs' ? 'active' : 'unknown' });
  }, ['jobs', 'input-output', 'alarms']);
  const scheduler = new PollingScheduler(new Map([['fake', provider]]), cache, schedulerOptions({ now: () => now }));
  scheduler.configure([{
    deviceId: 'device-1', providerId: 'fake', site: 'HN', mode: 'continuous',
    activeEventIds: [], capabilities: ['jobs', 'input-output', 'alarms'],
    intervalsMs: { jobs: 3_000, 'input-output': 3_000, alarms: 3_000 },
  }]);
  await scheduler.tick();
  assert.deepEqual(calls, ['jobs', 'alarms', 'input-output']);
  now += 1;
  await scheduler.tick();
  assert.deepEqual(calls, ['jobs', 'alarms', 'input-output']);
  now += 1;
  await scheduler.tick();
  assert.deepEqual(calls, ['jobs', 'alarms', 'input-output']);
  assert.equal(scheduler.diagnostics().find((item) => item.capability === 'input-output').collectionMode, 'active');
});

test('Business: scheduler enforces per-device single-flight across capabilities', async () => {
  let releases = 0;
  let active = 0;
  let maximum = 0;
  const provider = new FakeMonitoringProvider('fake', async ({ deviceId, capability, signal }) => {
    active += 1;
    maximum = Math.max(maximum, active);
    await new Promise((resolve) => setTimeout(resolve, 2));
    active -= 1;
    releases += 1;
    return observation(deviceId, { capability, signal });
  }, ['resources', 'jobs']);
  const scheduler = new PollingScheduler(new Map([['fake', provider]]), new MonitoringStateCache(), schedulerOptions({ concurrency: 4 }));
  scheduler.configure([{
    deviceId: 'device-1', providerId: 'fake', site: 'HN', mode: 'continuous',
    activeEventIds: [], capabilities: ['resources', 'jobs'],
    intervalsMs: { resources: 8_000, jobs: 3_000 },
  }]);
  await scheduler.tick();
  assert.equal(releases, 2);
  assert.equal(maximum, 1);
});

test('Business: scheduler prioritizes status and jobs while aging lower-priority resources', async () => {
  const order = [];
  const provider = new FakeMonitoringProvider('fake', async ({ capability }) => {
    order.push(capability);
    return observation('device-1', { capability, workload: capability === 'jobs' ? 'idle' : 'unknown' });
  }, ['reachability', 'jobs', 'resources', 'identity']);
  const scheduler = new PollingScheduler(new Map([['fake', provider]]), new MonitoringStateCache(), schedulerOptions({ concurrency: 4 }));
  scheduler.configure([{
    deviceId: 'device-1', providerId: 'fake', site: 'HN', mode: 'continuous', activeEventIds: [],
    capabilities: ['identity', 'resources', 'jobs', 'reachability'],
    intervalsMs: { identity: 86_400_000, resources: 8_000, jobs: 3_000, reachability: 3_000 },
  }]);
  await scheduler.tick();
  assert.equal(order[0], 'reachability');
  await scheduler.tick();
  assert.equal(order.includes('jobs'), true);
  assert.equal(order.includes('identity'), true);
});

test('Business: synthetic 40-device fleet stays bounded and measures conditional request volume', async () => {
  const requestWeight = { identity: 1, reachability: 1, resources: 2, jobs: 3, 'input-output': 1, alarms: 2 };
  const totalByDevice = new Map();
  let active = 0;
  let maximumActive = 0;
  const provider = new FakeMonitoringProvider('titan-live', async ({ deviceId, capability }) => {
    active += 1;
    maximumActive = Math.max(maximumActive, active);
    await new Promise((resolve) => setTimeout(resolve, 2));
    active -= 1;
    totalByDevice.set(deviceId, (totalByDevice.get(deviceId) ?? 0) + requestWeight[capability]);
    return observation(deviceId, {
      capability,
      workload: capability === 'jobs'
        ? Number(deviceId.split('-').at(-1)) % 2 === 0 ? 'active' : 'idle'
        : 'unknown',
    });

  }, ['identity', 'reachability', 'resources', 'jobs', 'input-output', 'alarms']);
  provider.requestCount = (deviceId) => totalByDevice.get(deviceId) ?? 0;
  const scheduler = new PollingScheduler(new Map([['titan-live', provider]]), new MonitoringStateCache(), schedulerOptions({
    concurrency: 8,
    timeoutMs: 50,
  }));
  scheduler.configure(Array.from({ length: 40 }, (_, index) => ({
    deviceId: `${index < 20 ? 'hn' : 'hcm'}-titan-${index}`,
    providerId: 'titan-live',
    site: index < 20 ? 'HN' : 'HCM',
    mode: index < 20 ? 'continuous' : 'event-driven',
    activeEventIds: index < 20 ? [] : ['synthetic-active-event'],
    capabilities: ['identity', 'reachability', 'resources', 'jobs', 'input-output', 'alarms'],
    intervalsMs: {
      identity: 86_400_000, reachability: 3_000, resources: 8_000, jobs: 3_000,
      'input-output': 3_000, alarms: 3_000,
    },
  })));
  for (let pass = 0; pass < 100; pass += 1) await scheduler.tick();
  const totalRequests = [...totalByDevice.values()].reduce((sum, value) => sum + value, 0);
  assert.equal(totalRequests, 340);
  assert.equal(maximumActive <= 8, true);
  assert.equal(scheduler.diagnostics().filter((item) => item.collectionMode === 'idle' && (item.capability === 'alarms' || item.capability === 'input-output')).length, 40);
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

  test('Business: TITAN service state accepts documented nested active output indexes', () => {
    const state = titanServiceStatesSchema.parse([{
      UID: 'service-1',
      ServiceState: {
        State: 'Encoding',
        ActiveInputIndex: [0],
        MainInputStatus: [2],
        ActiveOutputIndexes: [[0, 1]],
        MainOutputStatus: [[0, 0], [91]],
      },
    }]);
    assert.deepEqual(state[0].ServiceState.ActiveOutputIndexes, [[0, 1]]);
    const normalized = normalizeTitanObservation('input-output', {
      deviceId: 'hn-transcoder-191',
      observedAt: nowIso,
      states: state,
    });

    test('Business: TITAN service compatibility handles arrays, empties, multiple services and rejects invalid types', () => {
      const valid = titanServiceStatesSchema.parse([
        { UID: 'service-1', ServiceState: { State: 'Encoding', ActiveOutputIndexes: [0, 1], MainInputStatus: [0] } },
        { UID: 'service-2', ServiceState: { State: 'Encoding', ActiveOutputIndexes: [[0, 1], [2]], MainInputStatus: [0, 1] } },
        { UID: 'service-3', ServiceState: { State: 'Stopped', ActiveOutputIndexes: [] } },
      ]);
      const normalized = normalizeTitanObservation('input-output', {
        deviceId: 'hn-transcoder-191',
        observedAt: nowIso,
        states: valid,
      });
      assert.equal(normalized.metrics.workload.outputCount, 5);
      assert.equal(titanServiceStatesSchema.safeParse([{ UID: 'bad', ServiceState: { ActiveOutputIndexes: ['0'] } }]).success, false);
      assert.equal(titanServiceStatesSchema.safeParse([{ UID: 'bad', ServiceState: { ActiveOutputIndexes: [[0, '1']] } }]).success, false);
    });

    test('Business: reachable remains valid while explicit unreachable updates and stale state stays last-known-good', () => {
      const cache = new MonitoringStateCache();
      cache.recordSuccess(observation('device-1', { capability: 'reachability', reachability: 'reachable' }));
      cache.recordSuccess(observation('device-1', { capability: 'jobs', reachability: 'unknown', workload: 'unknown' }));
      assert.equal(cache.state('device-1').reachability, 'reachable');
      cache.recordSuccess(observation('device-1', { capability: 'reachability', reachability: 'unreachable', observedAt: '2026-12-07T10:00:01Z', receivedAt: '2026-12-07T10:00:01Z' }));
      assert.equal(cache.state('device-1').reachability, 'unreachable');
      cache.markFreshness(Date.parse('2026-12-07T10:10:00Z'), () => 1_000);
      assert.equal(cache.state('device-1').reachability, 'unreachable');
      assert.equal(cache.state('device-1').freshness, 'stale');
    });

    test('Business: partial capability failure preserves valid CPU and RAM', () => {
      const cache = new MonitoringStateCache();
      cache.recordSuccess(observation('device-1', {
        capability: 'resources',
        metrics: {
          cpu: { utilizationPercent: 32.6, observedAt: nowIso, source: 'titan-live', dataQuality: 'provider-reported' },
          memory: { usedBytes: 40, totalBytes: 100, utilizationPercent: 40, observedAt: nowIso, source: 'titan-live', dataQuality: 'provider-reported' },
        },
      }));
      cache.recordFailure('device-1', 'jobs', '2026-12-07T10:00:01Z', 'schema', 'PROVIDER_SCHEMA_ERROR:field=1.ServiceState.ActiveOutputIndexes;expected=invalid_union');
      const resources = cache.state('device-1').latestByCapability.resources.observation.metrics;
      assert.equal(resources.cpu.utilizationPercent, 32.6);
      assert.equal(resources.memory.utilizationPercent, 40);
    });

    test('Business: empty alarms remain neutral and do not imply healthy', () => {
      const normalized = normalizeTitanObservation('alarms', {
        deviceId: 'hn-transcoder-191',
        observedAt: nowIso,
        alarms: [],
        alarmCount: 0,
      });
      assert.equal(normalized.health, 'unknown');
      assert.deepEqual(normalized.alarms, []);
    });
    assert.equal(normalized.metrics.workload.outputCount, 2);
  });

  test('Business: unknown capability does not overwrite established device reachability or workload', () => {
    const cache = new MonitoringStateCache();
    cache.recordSuccess(observation('device-1', {
      capability: 'reachability',
      reachability: 'reachable',
    }));
    cache.recordSuccess(observation('device-1', {
      capability: 'resources',
      reachability: 'unknown',
      workload: 'unknown',
    }));
    assert.equal(cache.state('device-1').reachability, 'reachable');
    assert.equal(cache.state('device-1').workload, 'unknown');
  });
  assert.equal(alarms.alarms[0].severity, 'warning');
  const inputOutput = normalizeTitanObservation('input-output', {
    deviceId: 'hn-transcoder-191',
    observedAt: nowIso,
    states: [{ UID: 'service-1', ServiceState: { MainInputStatus: [99], MainOutputStatus: [[99]] } }],
  });
  assert.equal(inputOutput.health, 'unknown');
});
