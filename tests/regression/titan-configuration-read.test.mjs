import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { syntheticInventory } from '../../src/modules/device-inventory/adapters/synthetic-inventory.ts';
import { RealReadOnlyTitanConfigurationProvider } from '../../src/modules/titan-configuration/adapters/titan-live-read/provider.ts';
import { compareJson } from '../../src/lib/comparison/diff-engine.ts';
import {
  sanitizedTitanReadError,
  titanReadMode,
} from '../../src/modules/titan-configuration/domain/read-contract.ts';

const device = syntheticInventory().devices.find((item) => item.id === 'hn-transcoder-191');
const registration = {
  deviceId: device.id,
  baseUrl: `http://${device.managementAddress}`,
  username: 'sanitized-user',
  password: 'sanitized-password',
  timeoutMs: 1000,
};

function response(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function readProvider(responses) {
  const requests = [];
  const fetcher = async (url, init) => {
    requests.push({ url, method: init.method, authorization: init.headers.Authorization });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  return {
    provider: new RealReadOnlyTitanConfigurationProvider(
      [registration],
      new Set(['2.17.0.1']),
      fetcher,
    ),
    requests,
  };
}

const completeTemplate = {
  ApiVersion: '2.17.0.1',
  FormatConfigurations: [{ Type: 'TSMuxer', TSMuxer: { Profiles: [] } }],
  Tracks: { VideoTracks: [{ Variants: [{ Codec: 'MPEG-4 AVC' }] }] },
};

test('Business: real-read provider lists Jobs with stable UID and normalized state', async () => {
  const harness = readProvider([
    response({ name: 'TITAN Live', uuid: 'device-opaque-id', version: '2.17.0.1' }),
    response([{ UID: 'job-stable-1', Name: 'Synthetic H264' }]),
    response([{ UID: 'job-stable-1', ServiceState: { State: 'Encoding' } }]),
  ]);
  const jobs = await harness.provider.listJobs(device);
  assert.deepEqual(jobs, [{ uid: 'job-stable-1', name: 'Synthetic H264', state: 'Running' }]);
  assert.deepEqual(harness.requests.map((request) => request.method), ['GET', 'GET', 'GET']);
  assert.equal(harness.requests.every((request) => request.authorization.startsWith('Basic ')), true);
  assert.equal(harness.requests[0].url.includes('/api/v1/system/information/version'), true);
  assert.equal(harness.requests.some((request) => request.url.includes('lite=1')), true);
});

test('Business: real-read provider retrieves only the selected complete Job configuration', async () => {
  const service = {
    UID: 'job-stable-1',
    Name: 'Synthetic H264',
    Device: { Template: completeTemplate },
  };
  const harness = readProvider([
    response({ name: 'TITAN Live', uuid: 'device-opaque-id', version: '2.17.0.1' }),
    response(service),
  ]);
  const result = await harness.provider.getJob(device, service.UID);
  assert.equal(result.uid, service.UID);
  assert.deepEqual(result.value, [service]);
  assert.equal(harness.requests.length, 2);
  assert.match(harness.requests[1].url, /\/services\/job-stable-1$/);
});

test('Business: real-read provider rejects unsupported versions and incomplete associated Templates', async () => {
  const unsupported = readProvider([
    response({ name: 'TITAN Live', uuid: 'device-opaque-id', version: '99.0' }),
  ]);
  await assert.rejects(
    unsupported.provider.getJob(device, 'job-stable-1'),
    /TITAN_READ_VERSION_UNSUPPORTED/,
  );

  const incomplete = readProvider([
    response({ name: 'TITAN Live', uuid: 'device-opaque-id', version: '2.17.0.1' }),
    response({ UID: 'job-stable-1', Name: 'Incomplete', Device: { Template: {} } }),
  ]);
  await assert.rejects(
    incomplete.provider.getJob(device, 'job-stable-1'),
    /TITAN_READ_SCHEMA_INVALID|TITAN_READ_TEMPLATE_INCOMPLETE/,
  );
});

test('Business: real-read provider rejects UID mismatch and unapproved device identity', async () => {
  const mismatch = readProvider([
    response({ name: 'TITAN Live', uuid: 'device-opaque-id', version: '2.17.0.1' }),
    response({ UID: 'other-job', Device: { Template: completeTemplate } }),
  ]);
  await assert.rejects(
    mismatch.provider.getJob(device, 'job-stable-1'),
    /TITAN_READ_JOB_UID_MISMATCH/,
  );

  const otherDevice = syntheticInventory().devices.find((item) => item.id === 'hn-transcoder-183');
  const harness = readProvider([]);
  await assert.rejects(
    harness.provider.getJob(otherDevice, 'job-stable-1'),
    /TITAN_READ_DEVICE_NOT_ALLOWED/,
  );
});

test('Business: real-read provider verifies known Inventory software identity', async () => {
  const inventoryDevice = { ...device, softwareVersion: '2.16.0.0' };
  const harness = readProvider([
    response({ name: 'TITAN Live', uuid: 'device-opaque-id', version: '2.17.0.1' }),
  ]);
  await assert.rejects(
    harness.provider.getJob(inventoryDevice, 'job-stable-1'),
    /TITAN_READ_DEVICE_IDENTITY_MISMATCH/,
  );
});

test('Business: complete TITAN Job compares accurately with a V13 Template', async () => {
  const template = JSON.parse(readFileSync(
    new URL('../../public/templates/HD_1audio.json', import.meta.url),
    'utf8',
  ));
  const service = {
    ...template[0],
    UID: 'job-v13-1',
  };
  const harness = readProvider([
    response({ name: 'TITAN Live', uuid: 'device-opaque-id', version: '2.17.0.1' }),
    response(service),
  ]);
  const job = await harness.provider.getJob(device, service.UID);
  const comparison = compareJson(job.value, template);
  assert.equal(comparison.summary.Modified, 1);
  assert.equal(comparison.summary.totalCompared > 100, true);
  assert.equal(comparison.rows.find((row) => row.path === '$[0].UID')?.differenceType, 'Modified');
});

test('Business: real-read provider sanitizes transport failures and never retries', async () => {
  const auth = readProvider([response({ message: 'secret detail' }, 401)]);
  await assert.rejects(auth.provider.listJobs(device), /TITAN_READ_AUTH_FAILED/);
  assert.equal(auth.requests.length, 1);

  const timeout = readProvider([Object.assign(new Error('abort'), { name: 'AbortError' })]);
  await assert.rejects(timeout.provider.listJobs(device), /TITAN_READ_NETWORK_ERROR/);
  assert.equal(timeout.requests.length, 1);
});

test('Business: TITAN read mode is explicit and never falls back from real mode', () => {
  assert.equal(titanReadMode({}), 'synthetic');
  assert.equal(titanReadMode({ HEADEND_TITAN_CONFIGURATION_READ_MODE: 'real-read-only' }), 'real-read-only');
  assert.throws(() => titanReadMode({ VERCEL: '1', HEADEND_TITAN_CONFIGURATION_READ_MODE: 'synthetic' }), /TITAN_READ_NOT_CONFIGURED/);
  assert.throws(() => titanReadMode({ HEADEND_TITAN_CONFIGURATION_READ_MODE: 'automatic' }), /TITAN_READ_MODE_INVALID/);
  assert.equal(sanitizedTitanReadError(new Error('fetch failed at https://secret.invalid')), 'TITAN_READ_NETWORK_ERROR');
});
