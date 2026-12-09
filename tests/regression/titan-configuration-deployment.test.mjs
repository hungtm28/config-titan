import assert from 'node:assert/strict';
import test from 'node:test';
import { syntheticInventory } from '../../src/modules/device-inventory/adapters/synthetic-inventory.ts';
import { canAccess } from '../../src/modules/live-event-topology/domain/internal-role.ts';
import {
  configurationFingerprint,
  validateImportCandidate,
} from '../../src/modules/titan-configuration/application/deployment-policy.ts';
import {
  consumeDeploymentApproval,
  createDeploymentApproval,
  deploymentAuditEvents,
  recordImportAttempt,
  recordDeploymentAudit,
} from '../../src/modules/titan-configuration/server/deployment-state.ts';
import { MockDeploymentProvider } from '../../src/modules/titan-configuration/adapters/mock-deployment-provider.ts';
import {
  createGeneratedImportCandidate,
  isImportCandidateCurrent,
} from '../../src/modules/titan-configuration/application/import-workflow.ts';
import {
  VENDOR_SERVICE_IMPORT_CONTRACT,
  classifyVendorCreateResponse,
  classifyVendorValidationResponse,
  hasCreateOnlyPreconditions,
} from '../../src/modules/titan-configuration/domain/vendor-import-contract.ts';
import { TitanLivePreflightProvider } from '../../src/modules/titan-configuration/adapters/titan-live-preflight/provider.ts';
import { assertTitanWriteCapableRole } from '../../src/modules/titan-configuration/domain/preflight-credentials.ts';
import { TitanLiveImportDeploymentProvider } from '../../src/modules/titan-configuration/adapters/titan-live-import/provider.ts';
import { TitanImportValidationTransport } from '../../src/modules/titan-configuration/adapters/titan-live-preflight/transport.ts';
import { validateDeviceInventoryImportScope } from '../../src/modules/titan-configuration/application/device-scope.ts';
import { titanImportInventoryReport } from '../../src/modules/titan-configuration/application/inventory-report.ts';
import { resolveImportRolloutScope } from '../../src/modules/titan-configuration/application/rollout-scope.ts';

const inventory = syntheticInventory().devices;
const device = inventory.find((item) => item.id === 'hn-transcoder-191');

function job(overrides = {}) {
  return {
    UID: 'new-job-uid',
    Name: 'Synthetic import job',
    Device: {
      Template: {
        Name: 'Synthetic template copy',
        UID: 'template-original',
      },
    },
    ...overrides,
  };
}

function candidate(input = {}) {
  return {
    deviceId: device.id,
    configuration: [job()],
    configurationSite: 'HN',
    templateName: 'Synthetic.json',
    ...input,
  };
}

test('Business: deployment validates stable UID and target site', () => {
  assert.equal(validateImportCandidate(candidate(), inventory, new Set()).valid, true);
  const siteMismatch = validateImportCandidate(candidate({ configurationSite: 'HCM' }), inventory, new Set());
  assert.equal(siteMismatch.valid, false);
  assert.ok(siteMismatch.issues.some((issue) => issue.code === 'DEVICE_SITE_MISMATCH'));
});

test('Business: deployment rejects existing UID and shared Template mutation', () => {
  const existing = validateImportCandidate(candidate(), inventory, new Set(['new-job-uid']));
  assert.equal(existing.valid, false);
  assert.ok(existing.issues.some((issue) => issue.code === 'EXISTING_JOB'));

  const shared = validateImportCandidate(candidate({
    configuration: [job({ Device: { Template: { Name: 'Shared', Shared: true } } })],
  }), inventory, new Set());
  assert.equal(shared.valid, false);
  assert.ok(shared.issues.some((issue) => issue.code === 'SHARED_TEMPLATE_CONFLICT'));
});

test('Business: deployment rejects missing or ambiguous Job identity', () => {
  const missing = validateImportCandidate(candidate({ configuration: [job({ UID: '' })] }), inventory, new Set());
  assert.equal(missing.valid, false);
  assert.ok(missing.issues.some((issue) => issue.code === 'INVALID_JOB_IDENTITY'));

  const multiple = validateImportCandidate(candidate({ configuration: [job(), job({ UID: 'other' })] }), inventory, new Set());
  assert.equal(multiple.valid, false);
  assert.ok(multiple.issues.some((issue) => issue.code === 'INCOMPATIBLE_SCHEMA'));
});

test('Business: monitoring roles do not authorize configuration deployment', () => {
  assert.equal(canAccess('viewer', 'admin'), false);
  assert.equal(canAccess('operator', 'admin'), false);
  assert.equal(canAccess('admin', 'admin'), true);
});

test('Business: deployment approval is one-use and bound to candidate hash', () => {
  const validation = validateImportCandidate(candidate(), inventory, new Set());
  assert.equal(validation.valid, true);
  const approval = createDeploymentApproval(validation.candidate, 1000);
  assert.equal(consumeDeploymentApproval(approval.id, validation.candidate, 1001), true);
  assert.equal(consumeDeploymentApproval(approval.id, validation.candidate, 1001), false);

  const changed = { ...validation.candidate, configurationHash: configurationFingerprint({ changed: true }) };
  const second = createDeploymentApproval(validation.candidate, 1000);
  assert.equal(consumeDeploymentApproval(second.id, changed, 1001), false);
});

test('Business: Generate and Import creates a fresh current candidate without prior download', () => {
  const signature = JSON.stringify({ template: 'Synthetic.json', site: 'HN', ipType: 'NonDRM' });
  const generated = JSON.stringify([job()]);
  const imported = createGeneratedImportCandidate(generated, signature, device.id);
  assert.notEqual(imported.json, generated);
  assert.notEqual(JSON.parse(imported.json)[0].UID, JSON.parse(generated)[0].UID);
  assert.equal(isImportCandidateCurrent(imported, signature, device.id), true);
  assert.equal(isImportCandidateCurrent(imported, `${signature}x`, device.id), false);
  assert.equal(isImportCandidateCurrent(imported, signature, 'hcm-transcoder-170'), false);
});

test('Business: Generate and Download and Generate and Import use equivalent generated payloads', () => {
  const generated = JSON.stringify([job()]);
  const downloadPayload = generated;
  const importCandidate = createGeneratedImportCandidate(
    generated,
    JSON.stringify({ template: 'Synthetic.json', site: 'HN' }),
    device.id,
  );
  assert.equal(downloadPayload, generated);
  const prepared = JSON.parse(importCandidate.json);
  const original = JSON.parse(downloadPayload);
  const preparedComparable = structuredClone(prepared);
  const originalComparable = structuredClone(original);
  preparedComparable[0].UID = originalComparable[0].UID;
  preparedComparable[0].Device.Template.UID = originalComparable[0].Device.Template.UID;
  assert.deepEqual(preparedComparable, originalComparable);
});

test('Business: independently prepared imports receive different Service and Template UIDs', () => {
  const source = JSON.stringify([job({
    Device: { Template: { Name: 'Synthetic template copy', UID: 'template-original' } },
    HostingPod: { UID: 'hosting-preserved' },
    Outputs: [[{ Outputs: [{ Uid: 'output-preserved', Url: 'synthetic' }] }]],
  })]);
  const signature = JSON.stringify({ template: 'Synthetic.json', site: 'HN' });
  const first = createGeneratedImportCandidate(source, signature, device.id);
  const second = createGeneratedImportCandidate(source, signature, device.id);
  const original = JSON.parse(source)[0];
  const firstJob = JSON.parse(first.json)[0];
  const secondJob = JSON.parse(second.json)[0];
  assert.notEqual(firstJob.UID, secondJob.UID);
  assert.notEqual(firstJob.Device.Template.UID, secondJob.Device.Template.UID);
  assert.equal(firstJob.HostingPod.UID, original.HostingPod.UID);
  assert.equal(firstJob.Outputs[0][0].Outputs[0].Uid, original.Outputs[0][0].Outputs[0].Uid);
  assert.equal(JSON.stringify(JSON.parse(source)[0]), JSON.stringify(original));
});

test('Business: duplicate exact import submissions are rejected', () => {
  const hash = configurationFingerprint({ unique: Date.now() });
  assert.equal(recordImportAttempt(hash, device.id), true);
  assert.equal(recordImportAttempt(hash, device.id), false);
});

test('Business: prepared Template UID collision is rejected by destination fixture', () => {
  const validation = validateImportCandidate(candidate({
    configuration: [job({ Device: { Template: {
      Name: 'Synthetic template copy',
      UID: 'template-destination-existing',
    } } })],
  }), inventory, new Set(), new Set(['template-destination-existing']));
  assert.equal(validation.valid, false);
  assert.ok(validation.issues.some((issue) => issue.code === 'SHARED_TEMPLATE_CONFLICT'));
});

test('Business: mock deployment never contacts a device and records sanitized audit evidence', async () => {
  const validation = validateImportCandidate(candidate(), inventory, new Set());
  assert.equal(validation.valid, true);
  const before = deploymentAuditEvents().length;
  const provider = new MockDeploymentProvider();
  const result = await provider.importNewJob(validation.candidate);
  assert.equal(result.outcome, 'simulated');
  recordDeploymentAudit({
    id: result.attemptId,
    actor: 'admin',
    action: 'import-new-job',
    mode: 'mock',
    deviceId: validation.candidate.deviceId,
    site: validation.candidate.deviceSite,
    configurationHash: validation.candidate.configurationHash,
    jobUid: validation.candidate.jobUid,
    outcome: 'simulated',
    code: 'MOCK_DEPLOYMENT_COMPLETE',
    timestamp: '2026-12-09T00:00:00.000Z',
  });
  const event = deploymentAuditEvents().at(-1);
  assert.equal(deploymentAuditEvents().length, before + 1);
  assert.equal('configuration' in event, false);
  assert.equal('credentials' in event, false);
});

test('Business: documented vendor import contract distinguishes create, modify and validation outcomes', () => {
  assert.deepEqual(VENDOR_SERVICE_IMPORT_CONTRACT.createOrModifyOne.roles, [
    'Api',
    'Operator',
    'Administrator',
  ]);
  assert.equal(VENDOR_SERVICE_IMPORT_CONTRACT.validate.path, '/api/v1/servicesmngt/services/validate');
  assert.deepEqual(classifyVendorValidationResponse(204), { safe: true, outcome: 'validated' });
  assert.deepEqual(classifyVendorValidationResponse(400), { safe: false, reason: 'VENDOR_VALIDATION_REJECTED' });
  assert.deepEqual(classifyVendorCreateResponse(201), { safe: true, outcome: 'created' });
  assert.deepEqual(classifyVendorCreateResponse(204), { safe: false, reason: 'VENDOR_RESPONSE_MODIFIED_EXISTING' });
  assert.deepEqual(classifyVendorCreateResponse(0), { safe: false, reason: 'VENDOR_RESPONSE_UNVERIFIED' });
});

test('Business: vendor create-only preconditions require absent Job and Template UIDs', () => {
  assert.equal(hasCreateOnlyPreconditions({
    jobUidAbsent: true,
    templateUidAbsent: true,
    serviceValidationAccepted: true,
  }), true);
  assert.equal(hasCreateOnlyPreconditions({
    jobUidAbsent: false,
    templateUidAbsent: true,
    serviceValidationAccepted: true,
  }), false);
  assert.equal(hasCreateOnlyPreconditions({
    jobUidAbsent: true,
    templateUidAbsent: false,
    serviceValidationAccepted: true,
  }), false);
  assert.equal(hasCreateOnlyPreconditions({
    jobUidAbsent: true,
    templateUidAbsent: true,
    serviceValidationAccepted: false,
  }), false);
});

test('Business: mock vendor fixtures fail closed for collision and ambiguous responses', () => {
  const accepted = classifyVendorCreateResponse(201);
  const collision = classifyVendorCreateResponse(204);
  const ambiguous = classifyVendorCreateResponse(0);
  assert.equal(accepted.safe, true);
  assert.equal(collision.safe, false);
  assert.equal(ambiguous.safe, false);
  assert.equal(collision.reason, 'VENDOR_RESPONSE_MODIFIED_EXISTING');
  assert.equal(ambiguous.reason, 'VENDOR_RESPONSE_UNVERIFIED');
});

function preflightHarness(queue, softwareVersion = '2.17.0.1') {
  const requests = [];
  const fetcher = async (url, init) => {
    requests.push({ url, method: init.method, body: init.body });
    const next = queue.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  const provider = new TitanLivePreflightProvider(
    new Map([[device.id, {
      deviceId: device.id,
      baseUrl: `http://${device.managementAddress}`,
      username: 'mock',
      password: 'mock',
      timeoutMs: 1000,
    }]]),
    new Set([softwareVersion]),
    fetcher,
  );
  return { provider, requests };
}

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function preflightCandidate() {
  const validation = validateImportCandidate(candidate(), inventory, new Set());
  assert.equal(validation.valid, true);
  return validation.candidate;
}

test('Business: real preflight validates identity, UID absence and vendor-only operation', async () => {
  const prepared = preflightCandidate();
  const harness = preflightHarness([
    jsonResponse({ name: 'TITAN', uuid: 'opaque', version: '2.17.0.1' }),
    jsonResponse([{ UID: 'existing-job', Name: 'Existing unrelated Job' }]),
    new Response('', { status: 404 }),
    new Response(null, { status: 204 }),
  ]);
  const result = await harness.provider.preflight(device, prepared);
  assert.equal(result.valid, true);
  assert.equal(result.vendorValidated, true);
  assert.equal(result.candidateHash, prepared.configurationHash);
  assert.deepEqual(harness.requests.map((request) => request.method), ['GET', 'GET', 'GET', 'POST']);
  assert.equal(harness.requests.at(-1).url.endsWith('/api/v1/servicesmngt/services/validate'), true);
  assert.equal(harness.requests.at(-1).body, JSON.stringify(prepared.configuration[0]));
});

test('Business: real preflight rejects Service UID, Job name and Template UID collisions', async () => {
  const prepared = preflightCandidate();
  const uidCollision = preflightHarness([
    jsonResponse({ name: 'TITAN', uuid: 'opaque', version: '2.17.0.1' }),
    jsonResponse([{ UID: prepared.jobUid, Name: 'Collision' }]),
  ]);
  assert.equal((await uidCollision.provider.preflight(device, prepared)).code, 'TITAN_PREFLIGHT_JOB_UID_COLLISION');

  const nameCollision = preflightHarness([
    jsonResponse({ name: 'TITAN', uuid: 'opaque', version: '2.17.0.1' }),
    jsonResponse([{ UID: 'different', Name: prepared.jobName }]),
  ]);
  assert.equal((await nameCollision.provider.preflight(device, prepared)).code, 'TITAN_PREFLIGHT_JOB_NAME_COLLISION');

  const templateCollision = preflightHarness([
    jsonResponse({ name: 'TITAN', uuid: 'opaque', version: '2.17.0.1' }),
    jsonResponse([]),
    jsonResponse({ UID: 'existing-template' }),
  ]);
  assert.equal((await templateCollision.provider.preflight(device, prepared)).code, 'TITAN_PREFLIGHT_TEMPLATE_UID_COLLISION');
});

test('Business: real preflight surfaces vendor errors and never falls back', async () => {
  const prepared = preflightCandidate();
  const rejected = preflightHarness([
    jsonResponse({ name: 'TITAN', uuid: 'opaque', version: '2.17.0.1' }),
    jsonResponse([]),
    new Response('', { status: 404 }),
    jsonResponse([{ Code: 'INVALID_PROFILE', Message: 'Profile rejected', Path: '/Device/Template' }], 400),
  ]);
  const result = await rejected.provider.preflight(device, prepared);
  assert.equal(result.valid, false);
  assert.equal(result.code, 'TITAN_PREFLIGHT_VENDOR_REJECTED');
  assert.equal(result.vendorErrors[0].message, 'Profile rejected');
  assert.equal(rejected.requests.at(-1).method, 'POST');

  const unsupported = preflightHarness([
    jsonResponse({ name: 'TITAN', uuid: 'opaque', version: '99.0' }),
  ]);
  const versionResult = await unsupported.provider.preflight(device, prepared);
  assert.equal(versionResult.code, 'TITAN_PREFLIGHT_VERSION_UNSUPPORTED');
  assert.equal(unsupported.requests.length, 1);
});

test('Business: shared TITAN credential requires a vendor write-capable role', () => {
  assert.equal(assertTitanWriteCapableRole('Operator'), 'Operator');
  assert.equal(assertTitanWriteCapableRole('Api'), 'Api');
  assert.equal(assertTitanWriteCapableRole('Administrator'), 'Administrator');
  assert.throws(() => assertTitanWriteCapableRole('Monitoring'), /TITAN_IMPORT_ROLE_INVALID/);
});

test('Business: import scope dynamically accepts all registered HN and HCM TITAN Live devices', () => {
  const liveIds = inventory
    .filter((item) => item.productFamily === 'TITAN Live')
    .map((item) => item.id);
  const scope = validateDeviceInventoryImportScope(inventory, liveIds);
  assert.equal(scope.hn, 20);
  assert.equal(scope.hcm, 20);
  assert.equal(scope.total, 40);
  assert.equal(scope.approved, 40);
  const report = titanImportInventoryReport(inventory, new Set(liveIds), new Set());
  assert.equal(report.length, 40);
  assert.equal(report.filter((item) => item.site === 'HN').length, 20);
  assert.equal(report.filter((item) => item.site === 'HCM').length, 20);
  assert.equal(report.every((item) => item.importEligibility === 'eligible'), true);
  assert.equal(report.every((item) => item.compatibility === 'unknown'), true);
  assert.equal(resolveImportRolloutScope(inventory, liveIds).size, 40);
  assert.throws(() => resolveImportRolloutScope(inventory, []), /ALLOWLIST_INVALID/);
  assert.throws(() => resolveImportRolloutScope(inventory, ['new-device']), /SCOPE_NOT_REGISTERED/);
});

test('Business: real lab import verifies exact UID and Template readback', async () => {
  const prepared = preflightCandidate();
  const service = structuredClone(prepared.configuration[0]);
  service.State = { State: 'Stopped' };
  const requests = [];
  const provider = new TitanLiveImportDeploymentProvider(new Map([[device.id, {
    deviceId: device.id,
    baseUrl: `http://${device.managementAddress}`,
    username: 'deployment',
    password: 'secret',
    timeoutMs: 1000,
  }]]), async (url, init) => {
    requests.push({ url, method: init.method, body: init.body });
    if (init.method === 'POST') return new Response(null, { status: 204 });
    if (url.includes('lite=1')) return jsonResponse([{ UID: service.UID, Name: service.Name }]);
    return jsonResponse(service);
  });
  const result = await provider.importNewJob(prepared);
  assert.equal(result.outcome, 'verified');
  assert.deepEqual(requests.map((request) => request.method), ['POST', 'GET', 'GET']);
  assert.equal(requests[0].url.endsWith('/services?new2110UIDs=1&keep2110SDPs=1'), true);
  assert.equal(requests[0].body, JSON.stringify([prepared.configuration[0]]));
});

test('Business: real lab import reports accepted, rejected and ambiguous outcomes without retry', async () => {
  const prepared = preflightCandidate();
  async function run(first) {
    let calls = 0;
    const provider = new TitanLiveImportDeploymentProvider(new Map([[device.id, {
      deviceId: device.id,
      baseUrl: `http://${device.managementAddress}`,
      username: 'deployment',
      password: 'secret',
      timeoutMs: 1000,
    }]]), async (url, init) => {
      calls += 1;
      if (init.method === 'POST') return first instanceof Error ? Promise.reject(first) : first;
      throw new Error('unexpected readback');
    });
    const result = await provider.importNewJob(prepared);
    return { result, calls };
  }
  const rejected = await run(jsonResponse([{ Message: 'rejected' }], 400));
  assert.equal(rejected.result.outcome, 'rejected');
  assert.equal(rejected.calls, 1);
  const ambiguous = await run(new Error('network closed'));
  assert.equal(ambiguous.result.outcome, 'uncertain');
  assert.equal(ambiguous.calls, 1);
});

test('Business: real lab import readback mismatch remains uncertain and never recovers destructively', async () => {
  const prepared = preflightCandidate();
  const wrong = structuredClone(prepared.configuration[0]);
  wrong.Device.Template.UID = 'different-template';
  const methods = [];
  const provider = new TitanLiveImportDeploymentProvider(new Map([[device.id, {
    deviceId: device.id,
    baseUrl: `http://${device.managementAddress}`,
    username: 'deployment',
    password: 'secret',
    timeoutMs: 1000,
  }]]), async (url, init) => {
    methods.push(init.method);
    if (init.method === 'POST') return new Response(null, { status: 204 });
    if (url.includes('lite=1')) return jsonResponse([{ UID: prepared.jobUid, Name: prepared.jobName }]);
    return jsonResponse(wrong);
  });
  const result = await provider.importNewJob(prepared);
  assert.equal(result.outcome, 'uncertain');
  assert.deepEqual(methods, ['POST', 'GET', 'GET']);
  assert.equal(methods.includes('DELETE'), false);
  assert.equal(methods.includes('PATCH'), false);
});

test('Business: POST 200 with messages still requires strict readback', async () => {
  const prepared = preflightCandidate();
  const service = structuredClone(prepared.configuration[0]);
  service.State = { State: 'Stopped' };
  const provider = new TitanLiveImportDeploymentProvider(new Map([[device.id, {
    deviceId: device.id,
    baseUrl: `http://${device.managementAddress}`,
    username: 'deployment',
    password: 'secret',
    timeoutMs: 1000,
  }]]), async (url, init) => {
    if (init.method === 'POST') return jsonResponse({ StoppedServices: [] }, 200);
    if (url.includes('lite=1')) return jsonResponse([{ UID: service.UID, Name: service.Name }]);
    return jsonResponse(service);
  });
  assert.equal((await provider.importNewJob(prepared)).outcome, 'verified');
});

test('Business: POST 204 never verifies without unique Job and stopped-state readback', async () => {
  const prepared = preflightCandidate();
  const service = structuredClone(prepared.configuration[0]);
  service.State = { State: 'Encoding' };
  const provider = new TitanLiveImportDeploymentProvider(new Map([[device.id, {
    deviceId: device.id,
    baseUrl: `http://${device.managementAddress}`,
    username: 'deployment',
    password: 'secret',
    timeoutMs: 1000,
  }]]), async (url, init) => {
    if (init.method === 'POST') return new Response(null, { status: 204 });
    if (url.includes('lite=1')) return jsonResponse([
      { UID: service.UID, Name: service.Name },
      { UID: 'duplicate-name', Name: service.Name },
    ]);
    return jsonResponse(service);
  });
  const duplicate = await provider.importNewJob(prepared);
  assert.equal(duplicate.outcome, 'uncertain');
  assert.equal(duplicate.code, 'TITAN_IMPORT_DUPLICATE_JOB_NAME');
});

test('Business: POST adapter preserves prepared Service and Template UIDs', async () => {
  const prepared = preflightCandidate();
  const captured = {};
  const service = structuredClone(prepared.configuration[0]);
  service.State = { State: 'Stopped' };
  const provider = new TitanLiveImportDeploymentProvider(new Map([[device.id, {
    deviceId: device.id,
    baseUrl: `http://${device.managementAddress}`,
    username: 'deployment',
    password: 'secret',
    timeoutMs: 1000,
  }]]), async (url, init) => {
    if (init.method === 'POST') {
      captured.body = JSON.parse(init.body);
      return new Response(null, { status: 204 });
    }
    if (url.includes('lite=1')) return jsonResponse([{ UID: service.UID, Name: service.Name }]);
    return jsonResponse(service);
  });
  await provider.importNewJob(prepared);
  assert.equal(captured.body[0].UID, prepared.jobUid);
  assert.equal(captured.body[0].Device.Template.UID, prepared.templateUid);
});

test('Business: vendor validation accepts documented 204 with an empty body', async () => {
  const transport = new TitanImportValidationTransport({
    deviceId: 'device',
    baseUrl: 'http://192.0.2.1',
    username: 'user',
    password: 'secret',
    timeoutMs: 1000,
  }, '2.17.0.1', async () => new Response(null, { status: 204 }));
  assert.deepEqual(await transport.validate({ Name: 'Synthetic' }), { valid: true });
});

test('Business: vendor validation reports unsupported status with sanitized diagnostics', async () => {
  const transport = new TitanImportValidationTransport({
    deviceId: 'device',
    baseUrl: 'http://192.0.2.1',
    username: 'user',
    password: 'secret',
    timeoutMs: 1000,
  }, '2.17.0.1', async () => new Response(JSON.stringify([{ Message: 'Unsupported response' }]), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  }));
  await assert.rejects(() => transport.validate({ Name: 'Synthetic' }), (error) => {
    assert.equal(error.message, 'TITAN_PREFLIGHT_VENDOR_RESULT_UNVERIFIED');
    assert.equal(error.diagnostic.stage, 'vendor-validation');
    assert.equal(error.diagnostic.method, 'POST');
    assert.equal(error.diagnostic.endpointPath, '/api/v1/servicesmngt/services/validate');
    assert.equal(error.diagnostic.status, 200);
    assert.equal(error.diagnostic.contentType, 'application/json');
    assert.equal(error.diagnostic.sanitizedVendorError, 'Unsupported response');
    return true;
  });
});

test('Business: vendor validation distinguishes auth, vendor errors and timeout', async () => {
  const base = {
    deviceId: 'device',
    baseUrl: 'http://192.0.2.1',
    username: 'user',
    password: 'secret',
    timeoutMs: 10,
  };
  const auth = new TitanImportValidationTransport(base, '2.17.0.1', async () => new Response(null, { status: 403 }));
  await assert.rejects(() => auth.validate({}), /TITAN_PREFLIGHT_AUTH_FAILED/);
  const rejected = new TitanImportValidationTransport(base, '2.17.0.1', async () => jsonResponse(
    [{ Code: 'INVALID', Message: 'Invalid Service', Path: '/Name' }],
    400,
  ));
  const result = await rejected.validate({});
  assert.equal(result.valid, false);
  assert.equal(result.errors[0].path, '/Name');
  const timed = new TitanImportValidationTransport(base, '2.17.0.1', async (_url, init) =>
    await new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))));
  await assert.rejects(() => timed.validate({}), /TITAN_PREFLIGHT_TIMEOUT/);
});

test('Business: HTTP 200 validation shapes require exact software profile opt-in', async () => {
  const previous = process.env.HEADEND_TITAN_VALIDATION_200_PROFILES;
  const base = {
    deviceId: 'device',
    baseUrl: 'http://192.0.2.1',
    username: 'user',
    password: 'secret',
    timeoutMs: 1000,
  };
  const shapes = [
    ['', 'empty-body'],
    ['[]', 'empty-json-array'],
    ['{}', 'empty-json-object'],
    ['[{}]', 'non-empty-json-array'],
    ['{"error":true}', 'non-empty-json-object'],
    ['not-json', 'invalid-json'],
    ['null', 'unexpected-response-type'],
  ];
  try {
    for (const [body, expectedShape] of shapes) {
      delete process.env.HEADEND_TITAN_VALIDATION_200_PROFILES;
      const transport = new TitanImportValidationTransport(base, '4.1.47.0-0', async () =>
        new Response(body, { status: 200, headers: { 'content-type': 'application/json' } }));
      await assert.rejects(() => transport.validate({}), (error) => {
        assert.equal(error.message, 'TITAN_PREFLIGHT_VENDOR_RESULT_UNVERIFIED');
        assert.equal(error.diagnostic.responseShape, expectedShape);
        return true;
      });
    }
    process.env.HEADEND_TITAN_VALIDATION_200_PROFILES = '4.1.47.0-0:empty-json-array';
    const approved = new TitanImportValidationTransport(base, '4.1.47.0-0', async () =>
      new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }));
    assert.deepEqual(await approved.validate({}), { valid: true });
    const wrongVersion = new TitanImportValidationTransport(base, '4.1.43.2-0', async () =>
      new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }));
    await assert.rejects(() => wrongVersion.validate({}), /TITAN_PREFLIGHT_VENDOR_RESULT_UNVERIFIED/);
  } finally {
    if (previous === undefined) delete process.env.HEADEND_TITAN_VALIDATION_200_PROFILES;
    else process.env.HEADEND_TITAN_VALIDATION_200_PROFILES = previous;
  }
});
