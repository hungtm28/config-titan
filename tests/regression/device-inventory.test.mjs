import assert from 'node:assert/strict';
import test from 'node:test';
import { syntheticInventory } from '../../src/modules/device-inventory/adapters/synthetic-inventory.ts';
import { validateInventoryDocument } from '../../src/modules/device-inventory/domain/schema.ts';
import { resolveDeviceCandidate } from '../../src/modules/device-inventory/application/resolver.ts';
import { generateTopology } from '../../src/modules/live-event-topology/application/generate-topology.ts';
import { monitoringDeviceIds } from '../../src/modules/live-event-topology/application/monitoring-inventory.ts';
import { inventoryConfigurationState } from '../../src/modules/device-inventory/domain/configuration.ts';
import { canAccess } from '../../src/modules/live-event-topology/domain/internal-role.ts';
import { parseAndValidateInventory } from '../../src/modules/device-inventory/domain/configuration.ts';
import { combineControlSubnetSuffix, hydrateInventoryAddresses } from '../../src/modules/device-inventory/domain/configuration.ts';
import { logicalNeaGroup } from '../../src/modules/device-inventory/application/logical-groups.ts';
import { managementUrl } from '../../src/modules/device-inventory/application/management-url.ts';

const inventory = validateInventoryDocument(syntheticInventory()).devices;

function event(site = 'HN') {
  return {
    id: 'event-1', identityKey: 'identity-1', deduplicationKey: 'dedupe-1', broadcastInstance: 'instance',
    title: 'Synthetic Event', checklistDate: '2026-12-07', startsAt: '2026-12-07T10:00:00+07:00',
    endsAt: '2026-12-07T11:00:00+07:00', timeZone: 'Asia/Ho_Chi_Minh', site, contributionType: 'srt',
    format: 'hd', eventType: 'synthetic', sourceFingerprint: 'source', sourceCoordinates: [{ worksheet: '07', row: 1 }],
    lifecycle: 'upcoming', sourceState: 'active', needsReview: [], allocations: [],
  };
}

function allocation(role, candidate, jobs = []) {
  return {
    id: 'allocation-1', eventId: 'event-1', rawRole: role, role, kind: 'device', branch: 'main',
    sourceCoordinate: { worksheet: '07', row: 1 }, deviceCandidates: [candidate],
    jobCandidates: jobs.map((name) => ({ name, confidence: 'inferred' })), warnings: [],
  };
}

test('Business: synthetic inventory contains approved 56-device dual-site scope', () => {
  assert.equal(inventory.length, 56);
  assert.equal(inventory.filter((device) => device.site === 'HN').length, 28);
  assert.equal(inventory.filter((device) => device.site === 'HCM').length, 28);
  assert.equal(inventory.filter((device) => device.productFamily === 'TITAN Edge').length, 12);
  assert.equal(inventory.filter((device) => device.productFamily === 'TITAN Live').length, 40);
  assert.equal(inventory.filter((device) => device.productFamily === 'NEA-Live').length, 4);
  assert.equal(inventory.every((device) => device.softwareVersion === null), true);
});

test('Business: inventory validation rejects duplicate ID and address', () => {
  const base = syntheticInventory();
  assert.throws(() => validateInventoryDocument({ ...base, devices: [...base.devices, base.devices[0]] }), /DUPLICATE_ID/);
  assert.throws(() => validateInventoryDocument({
    ...base,
    devices: [{ ...base.devices[0], id: 'copy-address' }, ...base.devices.slice(1), { ...base.devices[1], id: 'address-copy', managementAddress: base.devices[0].managementAddress }],
  }), /DUPLICATE_ADDRESS/);
});

test('Business: inventory validation rejects invalid required identity fields', () => {
  assert.throws(() => validateInventoryDocument({ schemaVersion: 1, source: 'local', devices: [{ id: '', site: 'HN' }] }));
});

test('Business: inventory missing configuration and authorization stay explicit', () => {
  assert.equal(inventoryConfigurationState({}), 'not-configured');
  assert.equal(inventoryConfigurationState({ path: '/private/inventory.json' }), 'local');
  assert.equal(inventoryConfigurationState({ synthetic: '1' }), 'synthetic');
  assert.equal(canAccess('viewer', 'viewer'), true);
  assert.equal(canAccess('operator', 'viewer'), true);
  assert.equal(canAccess(undefined, 'viewer'), false);
});

test('Business: suffix inventory uses separately configured control subnet', () => {
  const value = hydrateInventoryAddresses({
    schemaVersion: 1,
    source: 'local',
    devices: [{ ...syntheticInventory().devices[0], managementAddress: null, managementSuffix: 65 }],
  }, '198.51.100.0/24');
  assert.equal(value.devices[0].managementAddress, '198.51.100.65');
  assert.equal('managementSuffix' in value.devices[0], false);
  assert.throws(() => combineControlSubnetSuffix(undefined, 65), /CONTROL_SUBNET/);
  assert.throws(() => combineControlSubnetSuffix('198.51.100.0/16', 65), /CONTROL_SUBNET/);
});

test('Business: blank management address hydrates from suffix before inventory validation', () => {
  const value = hydrateInventoryAddresses({
    schemaVersion: 1,
    source: 'local',
    devices: [{ ...syntheticInventory().devices[0], managementAddress: '  ', managementSuffix: 191 }],
  }, '198.51.100.0/24');
  assert.equal(value.devices[0].managementAddress, '198.51.100.191');
  assert.equal('managementSuffix' in value.devices[0], false);
});

test('Business: full inventory pipeline hydrates every missing address form from suffix', () => {
  for (const address of [null, '', '   ', undefined]) {
    const device = { ...syntheticInventory().devices[0], managementSuffix: 191 };
    if (address === undefined) delete device.managementAddress;
    else device.managementAddress = address;
    const loaded = parseAndValidateInventory(JSON.stringify({
      schemaVersion: 1,
      source: 'local',
      devices: [device],
    }), '198.51.100.0/24');
    assert.equal(loaded.devices[0].managementAddress, '198.51.100.191');
  }
});

test('Business: inventory parser accepts UTF-8 BOM without changing document identity', () => {
  const raw = JSON.stringify({
    schemaVersion: 1,
    source: 'local',
    devices: [syntheticInventory().devices[0]],
  });
  assert.deepEqual(parseAndValidateInventory(`\uFEFF${raw}`), parseAndValidateInventory(raw));
});

test('Business: actual suffix-only TITAN 191 shape hydrates and remains monitoring eligible', async () => {
  const value = hydrateInventoryAddresses({
    schemaVersion: 1,
    source: 'local',
    devices: [{
      ...syntheticInventory().devices.find((device) => device.id === 'hn-transcoder-191'),
      managementAddress: '',
      managementSuffix: 191,
      managementPort: null,
      monitoringProvider: 'pilot-hn',
      monitoringEnabled: true,
      monitoringScope: 'continuous',
    }],
  }, '198.51.100.0/24');
  const validated = validateInventoryDocument(value);
  const device = validated.devices[0];
  assert.equal(device.managementAddress, '198.51.100.191');
  assert.equal(device.monitoringProvider, 'pilot-hn');
  assert.equal(device.monitoringEnabled, true);
  assert.equal(device.monitoringScope, 'continuous');
  assert.equal(device.productFamily, 'TITAN Live');
});

test('Business: management URL uses family defaults and rejects unsafe overrides', () => {
  const edge = inventory.find((device) => device.block === 'gateway');
  const live = inventory.find((device) => device.productFamily === 'TITAN Live');
  const nea = inventory.find((device) => device.block === 'nea-live');
  assert.match(managementUrl(edge), /^http:\/\//);
  assert.match(managementUrl(live), /^http:\/\//);
  assert.match(managementUrl(nea), /^https:\/\/.*:8443\/admin\/ott_live\.php$/);
  assert.equal(managementUrl({ ...live, managementUrl: `https://${live.managementAddress}:9443/custom` }), `https://${live.managementAddress}:9443/custom`);
  assert.equal(managementUrl({ ...live, managementUrl: 'javascript:alert(1)' }), undefined);
  assert.equal(managementUrl({ ...live, managementUrl: 'http://192.0.2.99/' }), undefined);
  assert.equal(managementUrl({ ...live, managementAddress: null }), undefined);
});

test('Business: all six explicit Encoder suffixes resolve without enabling HCM monitoring', () => {
  for (const [site, suffix, expected] of [
    ['HN', 216, 'hn-encoder-216'],
    ['HN', 217, 'hn-encoder-217'],
    ['HN', 218, 'hn-encoder-218'],
    ['HCM', 213, 'hcm-encoder-213'],
    ['HCM', 214, 'hcm-encoder-214'],
    ['HCM', 215, 'hcm-encoder-215'],
  ]) {
    const candidate = { name: `Enc ${suffix}`, branch: 'unknown', confidence: 'inferred', site };
    const resolution = resolveDeviceCandidate(event(site), allocation('encoder', candidate), candidate, inventory);
    assert.equal(resolution.status, 'resolved');
    assert.equal(resolution.device.id, expected);
  }
  assert.equal(inventory.filter((device) => device.site === 'HCM' && device.block === 'encoder').every((device) => device.monitoringScope === 'continuous'), true);
});

test('Business: exact management IP resolves independent of suffix ambiguity', () => {
  const result = resolveDeviceCandidate(
    event(),
    allocation('transcoder', { name: 'TITAN 183', managementIp: '192.0.2.183', branch: 'main', confidence: 'verified' }),
    { name: 'TITAN 183', managementIp: '192.0.2.183', branch: 'main', confidence: 'verified' },
    inventory,
  );
  assert.equal(result.status, 'resolved');
  assert.equal(result.device.id, 'hn-transcoder-183');
});

test('Business: suffix resolution requires site and block context', () => {
  const hcm = resolveDeviceCandidate(
    event(),
    allocation('contribution', { name: 'GW 64 HCM', site: 'HCM', branch: 'backup', confidence: 'inferred' }),
    { name: 'GW 64 HCM', site: 'HCM', branch: 'backup', confidence: 'inferred' },
    inventory,
  );
  assert.equal(hcm.status, 'resolved');
  assert.equal(hcm.device.id, 'hcm-gateway-64');
  assert.equal(hcm.device.monitoringScope, 'continuous');
});

test('Business: explicit alias resolves only inside site and block context', () => {
  const configuredAlias = { ...inventory.find((device) => device.id === 'hcm-gateway-64'), aliases: ['Gateway Backup'] };
  const candidate = { name: 'Gateway Backup', site: 'HCM', branch: 'backup', confidence: 'inferred' };
  const result = resolveDeviceCandidate(event('HN'), allocation('contribution', candidate), candidate, [
    configuredAlias,
    ...inventory.filter((device) => device.id !== 'hcm-gateway-64'),
  ]);
  assert.equal(result.status, 'resolved');
  assert.equal(result.device.id, 'hcm-gateway-64');
});

test('Business: ambiguous suffix is reported without choosing a device', () => {
  const candidates = [
    { ...inventory.find((device) => device.id === 'hn-transcoder-183'), id: 'duplicate-a', managementAddress: '198.51.100.183' },
    { ...inventory.find((device) => device.id === 'hn-transcoder-183'), id: 'duplicate-b', managementAddress: '203.0.113.183' },
  ];
  const candidate = { name: 'TITAN 183', branch: 'main', confidence: 'inferred' };
  const result = resolveDeviceCandidate(event(), allocation('transcoder', candidate), candidate, candidates);
  assert.equal(result.status, 'ambiguous');
  assert.equal(result.device, undefined);
});

test('Business: multicast and signal source remain out of monitoring scope', () => {
  const signalAllocation = { ...allocation('unknown', { name: '239.1.1.1:5000', branch: 'unknown', confidence: 'inferred' }), kind: 'signal-source' };
  const result = resolveDeviceCandidate(event(), signalAllocation, signalAllocation.deviceCandidates[0], inventory);
  assert.equal(result.status, 'out-of-scope');
});

test('Business: multiple jobs retain one physical inventory identity', () => {
  const sourceEvent = event();
  sourceEvent.allocations = [allocation('transcoder', { name: 'TITAN 183', managementIp: '192.0.2.183', branch: 'main', confidence: 'verified' }, ['Job-A', 'Job-B'])];
  const topology = generateTopology(sourceEvent, '2026-12-07T00:00:00Z', inventory);
  assert.equal(topology.nodes[0].deviceId, 'hn-transcoder-183');
  assert.deepEqual(topology.nodes[0].jobIds, ['Job-A', 'Job-B']);
});

test('Business: HCM backup Transcoder and NEA pair resolve cross-site', () => {
  const sourceEvent = event('HN');
  const tx = { name: 'TITAN 170', site: 'HCM', branch: 'backup', confidence: 'inferred' };
  const neaMain = { name: 'NEA-Live Main', site: 'HCM', branch: 'main', confidence: 'inferred' };
  const neaSlave = { name: 'NEA-Live Slave', site: 'HCM', branch: 'backup', confidence: 'inferred' };
  const transcoder = resolveDeviceCandidate(sourceEvent, allocation('transcoder', tx), tx, inventory);
  const main = resolveDeviceCandidate(sourceEvent, allocation('origin', neaMain), neaMain, inventory);
  const slave = resolveDeviceCandidate(sourceEvent, allocation('origin', neaSlave), neaSlave, inventory);
  assert.equal(transcoder.device.id, 'hcm-transcoder-170');
  assert.equal(transcoder.device.monitoringScope, 'event-driven');
  assert.equal(main.device.id, 'hcm-nea-live-223');
  assert.equal(slave.device.id, 'hcm-nea-live-224');
});

test('Business: HCM Decoder and Encoder resolve from complete inventory', () => {
  const decoderCandidate = { name: 'Decoder 200', site: 'HCM', branch: 'main', confidence: 'inferred' };
  const encoderCandidate = { name: 'Encoder 213', site: 'HCM', branch: 'main', confidence: 'inferred' };
  const decoder = resolveDeviceCandidate(event(), allocation('decoder', decoderCandidate), decoderCandidate, inventory);
  const encoder = resolveDeviceCandidate(event(), allocation('encoder', encoderCandidate), encoderCandidate, inventory);
  assert.equal(decoder.status, 'resolved');
  assert.equal(encoder.status, 'resolved');
});

test('Business: unresolved and KUMO physical-only preserve original allocations', () => {
  const unknownCandidate = { name: 'Unknown Encoder 999', branch: 'main', confidence: 'inferred' };
  const kumoCandidate = { name: 'KUMO', branch: 'unknown', confidence: 'inferred' };
  const unresolved = resolveDeviceCandidate(event(), allocation('encoder', unknownCandidate), unknownCandidate, inventory);
  const kumo = resolveDeviceCandidate(event(), allocation('processor', kumoCandidate), kumoCandidate, inventory);
  assert.equal(unresolved.status, 'unresolved');
  assert.equal(kumo.status, 'physical-only');
  const sourceEvent = event();
  sourceEvent.allocations = [allocation('encoder', { name: 'Unknown Encoder 999', branch: 'main', confidence: 'inferred' })];
  const topology = generateTopology(sourceEvent, '2026-12-07T00:00:00Z', inventory);
  assert.equal(topology.nodes[0].label, 'Unknown Encoder 999');
  assert.equal(topology.nodes[0].resolutionStatus, 'unresolved');
  assert.deepEqual(monitoringDeviceIds([{ ...topology, nodes: topology.nodes.map((node) => ({ ...node, label: 'KUMO', deviceId: 'kumo:1' })) }]), []);
});

test('Business: inherited Event Site HCM backup resolves unique exact IP or suffix', () => {
  const exactCandidate = { name: 'TITAN 170', managementIp: '192.0.2.170', site: 'HN', siteEvidence: 'inherited', branch: 'backup', confidence: 'verified' };
  const exactAllocation = { ...allocation('transcoder', exactCandidate), rawRole: '5b. Trancoder bk', branch: 'backup' };
  const exact = resolveDeviceCandidate(event('HN'), exactAllocation, exactCandidate, inventory);
  assert.equal(exact.status, 'resolved');
  assert.equal(exact.device.site, 'HCM');
  assert.equal(exact.siteEvidence, 'inherited');

  const suffixCandidate = { name: 'TITAN 170', site: 'HN', siteEvidence: 'inherited', branch: 'backup', confidence: 'verified' };
  const suffix = resolveDeviceCandidate(event('HN'), exactAllocation, suffixCandidate, inventory);
  assert.equal(suffix.status, 'resolved');
  assert.equal(suffix.device.id, 'hcm-transcoder-170');
});

test('Business: legacy parser candidate preserves inherited site provenance', () => {
  const candidate = {
    name: 'TITAN 170',
    managementIp: '192.0.2.170',
    deviceId: 'HN:192.0.2.170',
    site: 'HN',
    branch: 'backup',
    confidence: 'verified',
  };
  const item = { ...allocation('transcoder', candidate), rawRole: '5b. Trancoder bk', branch: 'backup' };
  const result = resolveDeviceCandidate(event('HN'), item, candidate, inventory);
  assert.equal(result.status, 'resolved');
  assert.equal(result.device.site, 'HCM');
  assert.equal(result.siteEvidence, 'inherited');
});

test('Business: explicit contradictory Device Site is never overridden', () => {
  const candidate = { name: 'TITAN 170', managementIp: '192.0.2.170', site: 'HN', siteEvidence: 'explicit', branch: 'backup', confidence: 'verified' };
  const item = { ...allocation('transcoder', candidate), rawRole: '5b. Trancoder bk', branch: 'backup' };
  const result = resolveDeviceCandidate(event('HN'), item, candidate, inventory);
  assert.equal(result.status, 'unresolved');
  assert.match(result.reason, /conflicts/);
});

test('Business: multicast, Job number and unknown suffix never become device identities', () => {
  const multicast = { name: '239.0.0.170', managementIp: '239.0.0.170', branch: 'backup', confidence: 'verified' };
  const jobNumber = { name: 'Job 170', branch: 'backup', confidence: 'inferred' };
  const unknown = { name: 'TITAN 82', branch: 'backup', confidence: 'verified' };
  const item = (candidate) => ({ ...allocation('transcoder', candidate), rawRole: 'Trancoder Backup', branch: 'backup' });
  assert.notEqual(resolveDeviceCandidate(event(), item(multicast), multicast, inventory).status, 'resolved');
  assert.notEqual(resolveDeviceCandidate(event(), item(jobNumber), jobNumber, inventory).status, 'resolved');
  assert.equal(resolveDeviceCandidate(event(), item(unknown), unknown, inventory).status, 'unresolved');
});

test('Business: role-qualified De 202/203 and GW65 restore verified suffix evidence', () => {
  for (const suffixValue of [202, 203]) {
    const candidate = { name: `De ${suffixValue}: HD.DE_${suffixValue}`, branch: 'main', confidence: 'inferred' };
    const result = resolveDeviceCandidate(event(), allocation('decoder', candidate), candidate, inventory);
    assert.equal(result.status, 'resolved');
    assert.equal(result.device.id, `hn-decoder-${suffixValue}`);
  }
  const gateway = { name: 'GW65', branch: 'main', confidence: 'inferred' };
  const result = resolveDeviceCandidate(event(), allocation('contribution', gateway), gateway, inventory);
  assert.equal(result.status, 'resolved');
  assert.equal(result.device.id, 'hn-gateway-65');
});

test('Business: duplicate HCM suffix candidate remains ambiguous', () => {
  const candidate = { name: 'TITAN 170', site: 'HN', siteEvidence: 'inherited', branch: 'backup', confidence: 'verified' };
  const duplicate = { ...inventory.find((device) => device.id === 'hcm-transcoder-170'), id: 'hcm-transcoder-170-copy' };
  const item = { ...allocation('transcoder', candidate), rawRole: 'Trancoder Backup', branch: 'backup' };
  const result = resolveDeviceCandidate(event(), item, candidate, [...inventory, duplicate]);
  assert.equal(result.status, 'ambiguous');
});

test('Business: KUMO is physical-only from role or column evidence', () => {
  const candidate = { name: '137: Event ID', branch: 'unknown', confidence: 'inferred' };
  for (const item of [
    { ...allocation('processor', candidate), rawRole: 'KUMO' },
    { ...allocation('processor', candidate), sourceCoordinate: { worksheet: '07', row: 1, columnName: '3. Cabin (Kumo)' } },
  ]) {
    assert.equal(resolveDeviceCandidate(event(), item, candidate, inventory).status, 'physical-only');
  }
});

test('Business: Nimble logical signal stays separate unless physical evidence exists', () => {
  const logical = { name: 'Source', branch: 'unknown', confidence: 'inferred' };
  const logicalItem = { ...allocation('signal-source', logical), kind: 'signal-source', rawRole: 'Thiết bị / Nimble' };
  assert.equal(resolveDeviceCandidate(event(), logicalItem, logical, inventory).status, 'logical-signal');
  const physical = { name: 'TITAN 183', managementIp: '192.0.2.183', branch: 'main', confidence: 'verified' };
  assert.equal(resolveDeviceCandidate(event(), allocation('transcoder', physical), physical, inventory).status, 'resolved');
});

test('Business: generic NEA creates logical group without fake physical links', () => {
  const candidate = { name: 'NEA-Live', branch: 'unknown', confidence: 'inferred' };
  const item = { ...allocation('origin', candidate, ['Channel-A']), rawRole: '6. NeaLine' };
  const sourceEvent = event();
  const resolution = resolveDeviceCandidate(sourceEvent, item, candidate, inventory);
  const group = logicalNeaGroup(sourceEvent, item, inventory, resolution);
  assert.equal(resolution.status, 'logical-group');
  assert.equal(group.associationState, 'pending-discovery');
  assert.equal(group.channelName, 'Channel-A');
  assert.equal(group.verifiedPhysicalDeviceIds.length, 0);
  assert.equal(group.candidatePhysicalDeviceIds.length, 4);
  sourceEvent.allocations = [
    allocation('transcoder', { name: 'TITAN 183', managementIp: '192.0.2.183', branch: 'main', confidence: 'verified' }),
    item,
  ];
  const topology = generateTopology(sourceEvent, '2026-12-07T00:00:00Z', inventory);
  assert.equal(topology.edges.some((edge) => topology.nodes.find((node) => node.id === edge.to)?.resolutionStatus === 'logical-group'), false);
});

test('Business: NEA logical group without channel identity stays missing', () => {
  const candidate = { name: 'NEA-Live', branch: 'unknown', confidence: 'inferred' };
  const item = { ...allocation('origin', candidate), rawRole: '6. NeaLine' };
  const sourceEvent = event();
  const resolution = resolveDeviceCandidate(sourceEvent, item, candidate, inventory);
  assert.equal(logicalNeaGroup(sourceEvent, item, inventory, resolution).associationState, 'missing-channel-identity');
});

test('Business: exact NEA physical allocation remains physical resolved', () => {
  const candidate = { name: 'NEA-Live Main', managementIp: '192.0.2.223', site: 'HCM', siteEvidence: 'explicit', branch: 'main', confidence: 'verified' };
  const item = allocation('origin', candidate);
  const result = resolveDeviceCandidate(event(), item, candidate, inventory);
  assert.equal(result.status, 'resolved');
  assert.equal(result.device.id, 'hcm-nea-live-223');
});
