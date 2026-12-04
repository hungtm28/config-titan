import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

globalThis.AsyncLocalStorage = AsyncLocalStorage;

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const templatesDirectory = path.join(root, 'public', 'templates');
const goldenPath = path.join(root, 'tests', 'fixtures', 'generation-golden.json');
const testIp = '192.0.2.254';
const testOutputIp = '192.0.2.10';

const syntheticRules = {
  IPTV_4K: {
    name: 'IPTV_4K',
    rules: [{
      input_pattern: '192.0.2.',
      port: 30120,
      valueMap: { '17': '117', '18': '118' },
      site_outputs: {
        HN: { url: '198.51.100.{{mapped_value}}:30120', vlan: 'test-hn' },
        HCM: { url: '203.0.113.{{mapped_value}}:30120', vlan: 'test-hcm' },
      },
    }],
  },
  IPTV: {
    name: 'IPTV',
    rules: [{
      input_pattern: '198.51.100.',
      port: 30120,
      site_outputs: {
        HN: { url: '203.0.113.{{x}}:30120', vlan: 'test-hn' },
        HCM: { url: '192.0.2.{{x}}:30120', vlan: 'test-hcm' },
      },
    }],
  },
  OTT: {
    name: 'OTT',
    rules: [{
      input_pattern: '203.0.113.',
      site_outputs: {
        HN: { url: '192.0.2.{{x}}', vlan: 'test-hn' },
        HCM: { url: '198.51.100.{{x}}', vlan: 'test-hcm' },
      },
    }],
  },
  DRM: {
    name: 'DRM',
    rules: [{
      input_pattern_prefix: '192.0.2.',
      port: 9000,
      valueMap: { '27': '227' },
      url: '203.0.113.{{mapped_value}}:9443',
      vlan: 'test-drm',
    }],
  },
};

const { workAsyncStorage } = require('next/dist/server/app-render/work-async-storage.external');
const { workUnitAsyncStorage } = require('next/dist/server/app-render/work-unit-async-storage.external');
const originalLoad = require('node:module')._load;
const mappingPath = require.resolve('../../src/lib/ip-mapping-rules.json');
require('node:module')._load = function loadWithSyntheticMapping(request, parent, isMain) {
  if (parent?.filename && path.resolve(parent.filename) === path.join(root, 'src', 'lib', 'actions.ts')) {
    const resolved = require('node:module')._resolveFilename(request, parent, isMain);
    if (resolved === mappingPath) return syntheticRules;
  }
  return originalLoad.call(this, request, parent, isMain);
};
const { generateJson } = require('../../src/lib/actions.ts');
require('node:module')._load = originalLoad;

const {
  createBatchState,
  getBatchCounts,
  resumePendingRows,
  retryFailedRows,
  runBatch,
} = require('../../src/lib/batch/engine.ts');
const { BATCH_LIMITS, BatchLimitError } = require('../../src/lib/batch/limits.ts');
const {
  buildBatchSummary,
  buildBatchSummaryCsv,
  buildBatchSummaryJson,
  buildBatchZip,
  listDownloadableFiles,
} = require('../../src/lib/batch/export.ts');
const { createZipArchive, crc32 } = require('../../src/lib/batch/zip.ts');
const { generateBatchChunk, validateBatch } = require('../../src/lib/batch-actions.ts');

function codecsOf(document) {
  const text = JSON.stringify(document).toUpperCase();
  return ['H264', 'H265'].filter((codec) => text.includes(codec));
}

function singleJobFixture(urls = [`udp://${testOutputIp}:30120`], name = 'Synthetic_H264') {
  return [{
    Name: name,
    Input: [{ IPInputList: [{ Url: `udp://${testIp}:5000` }] }],
    Device: {
      Template: {
        Name: name,
        Tracks: {
          VideoTracks: [{
            Variants: [{
              LogoInsertions: [{ Enable: true, FileName: 'synthetic-logo.png', Left: 1, Top: 2 }],
            }],
          }],
        },
        FormatConfigurations: [{
          Type: 'Multi TS',
          TSMuxer: { Profiles: [{ TracksMapping: { VideoTrackList: [{ VariantIdx: 0 }] } }] },
        }],
      },
    },
    Outputs: [urls.map((url) => ({ Outputs: [{ Url: url, Interface: 'synthetic-interface' }] }))],
  }];
}

function multiJobFixture(urls) {
  return [
    ...singleJobFixture(urls, 'EPL_Synthetic_H265'),
    ...singleJobFixture(urls, 'EPL_Synthetic_H264'),
  ];
}

function entry(filename, fixture, overrides = {}) {
  return {
    filename,
    displayName: filename.replace(/\.json$/i, ''),
    enabled: true,
    displayOrder: 1,
    fileSize: 1,
    contentHash: `hash-${filename}`,
    jobCount: fixture.length,
    detectedCodecs: codecsOf(fixture),
    validationStatus: 'valid',
    configuratorCompatible: true,
    templateRevision: 1,
    ...overrides,
  };
}

function makeCatalog(entries) {
  return {
    templates: entries.map((item) => item.filename),
    configuratorTemplates: entries.filter((item) => item.configuratorCompatible).map((item) => item.filename),
    entries,
  };
}

// File names must exist in the real catalog because the shared generateJson checks it before fetching.
const fixtures = {
  'HD_1audio.json': singleJobFixture(),
  '4K_1audio.json': singleJobFixture(),
  'EPL_HD_1audio.json': multiJobFixture([`udp://${testOutputIp}:30120`]),
};
const baseCatalog = makeCatalog(
  Object.entries(fixtures).map(([filename, fixture]) => entry(filename, fixture)),
);

function row(template, overrides = {}) {
  return { template, site: 'HN', ipType: 'NonDRM', ipOutput: '17', logo: '', logoPosition: '', ...overrides };
}

function deps(overrides = {}) {
  return { catalog: baseCatalog, ipMappingRules: syntheticRules, generate: generateJson, ...overrides };
}

async function withFixtures(fixtureMap, operation) {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const name = decodeURIComponent(path.posix.basename(new URL(input).pathname));
    const fixture = fixtureMap[name];
    if (!fixture) return new Response('missing', { status: 404 });
    return new Response(JSON.stringify(fixture), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  try {
    return await workAsyncStorage.run(
      { route: '/regression' },
      () => workUnitAsyncStorage.run(
        { type: 'request', headers: new Headers({ host: 'baseline.invalid' }) },
        operation,
      ),
    );
  } finally {
    globalThis.fetch = previousFetch;
  }
}

function stubGenerate(map, calls = []) {
  return async (values) => {
    calls.push(values.template);
    const output = map[values.template];
    if (output instanceof Error) throw output;
    if (typeof output === 'function') return output(values);
    return JSON.stringify(output);
  };
}

function issueCodes(state, index = 0) {
  return state.rows[index].issues.map((issue) => `${issue.severity}:${issue.code}`);
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function readZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const endOffset = bytes.length - 22;
  assert.equal(view.getUint32(endOffset, true), 0x06054b50);
  const count = view.getUint16(endOffset + 10, true);
  let cursor = view.getUint32(endOffset + 16, true);
  const decoder = new TextDecoder();
  const entries = {};
  for (let i = 0; i < count; i += 1) {
    assert.equal(view.getUint32(cursor, true), 0x02014b50);
    const crc = view.getUint32(cursor + 16, true);
    const size = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    assert.equal(view.getUint32(localOffset, true), 0x04034b50);
    const dataStart = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
    const data = bytes.subarray(dataStart, dataStart + size);
    assert.equal(crc32(data), crc);
    entries[name] = decoder.decode(data);
    cursor += 46 + nameLength;
  }
  return entries;
}

test('Business: one-row batch equals the single Configurator output and filename', async () => {
  const input = row('HD_1audio.json');
  const single = await withFixtures(fixtures, () => generateJson({ ...input }));
  const state = await withFixtures(fixtures, () => runBatch([input], deps()));

  assert.equal(state.rows.length, 1);
  assert.equal(state.rows[0].status, 'success');
  assert.equal(state.rows[0].result.content, single);
  assert.equal(state.rows[0].result.filename, 'HN_HD_1audio_17.json');
  assert.equal(state.rows[0].attempts, 1);
  assert.deepEqual(getBatchCounts(state), {
    total: 1, pending: 0, processing: 0, success: 1, failed: 0, errors: 0, warnings: 0,
  });
});

test('Business: multi-row batch across templates, sites and Job counts matches individual generation', async () => {
  const inputs = [
    row('HD_1audio.json'),
    row('HD_1audio.json', { site: 'HCM' }),
    row('4K_1audio.json', { site: 'HCM', ipOutput: '18' }),
    row('EPL_HD_1audio.json'),
    row('EPL_HD_1audio.json', { site: 'HCM', ipType: 'DRM', ipOutput: '27' }),
  ];
  const state = await withFixtures(fixtures, () => runBatch(inputs, deps()));

  assert.deepEqual(state.rows.map((item) => item.status), Array(5).fill('success'));
  for (const [index, input] of inputs.entries()) {
    const single = await withFixtures(fixtures, () => generateJson({ ...input }));
    assert.equal(state.rows[index].result.content, single, `row ${index + 1}`);
  }
  assert.deepEqual(state.rows.map((item) => item.result.jobCount), [1, 1, 1, 2, 2]);
  assert.deepEqual(state.rows[3].result.codecs, ['H264', 'H265']);
  assert.deepEqual(
    state.rows[3].result.jobNames,
    ['EPL_HN_EPL_HD_1audio_17_H265', 'EPL_HN_EPL_HD_1audio_17_H264'],
  );
  assert.equal(state.rows[3].result.filename, 'EPL_HN_EPL_HD_1audio_17.json');
  assert.equal(state.rows[1].result.filename, 'HCM_HD_1audio_17.json');
  assert.match(state.rows[1].result.content, /test-hcm/);
  assert.match(state.rows[0].result.content, /test-hn/);
});

test('Business: a failing row does not discard valid rows and retry keeps successful results', async () => {
  const inputs = [
    row('HD_1audio.json'),
    row('does-not-exist.json'),
    row('4K_1audio.json', { ipOutput: '99' }),
    row('HD_1audio.json', { site: 'HCM' }),
  ];
  const frozen = JSON.stringify(inputs);
  const state = await withFixtures(fixtures, () => runBatch(inputs, deps()));
  assert.equal(JSON.stringify(inputs), frozen, 'inputs are never modified');

  assert.deepEqual(state.rows.map((item) => item.status), ['success', 'failed', 'failed', 'success']);
  assert.equal(state.rows[1].failure.phase, 'validation');
  assert.ok(state.rows[0].result.content.length > 0);
  assert.ok(state.rows[3].result.content.length > 0);
  assert.equal(state.rows[1].attempts, 0);
  assert.equal(listDownloadableFiles(state).length, 2);

  const retried = await withFixtures(fixtures, () => retryFailedRows(state, deps(), {
    replacements: { 'row-3': row('4K_1audio.json', { ipOutput: '18' }) },
  }));
  assert.deepEqual(retried.rows.map((item) => item.status), ['success', 'failed', 'success', 'success']);
  assert.equal(retried.rows[0].result.content, state.rows[0].result.content);
  assert.equal(retried.rows[0].attempts, 1, 'successful rows are not regenerated');
  assert.equal(retried.rows[2].attempts, 1);
  assert.equal(retried.rows[2].input.ipOutput, '18');
  assert.equal(retried.rows[1].input.template, 'does-not-exist.json', 'no automatic correction');
});

test('Business: generation failures are isolated and retried until they pass', async () => {
  const calls = [];
  let failuresLeft = 1;
  const generate = stubGenerate({
    'HD_1audio.json': fixtures['HD_1audio.json'],
    '4K_1audio.json': () => {
      if (failuresLeft > 0) {
        failuresLeft -= 1;
        throw new Error('Failed to load template: 4K_1audio.json');
      }
      return JSON.stringify(fixtures['4K_1audio.json']);
    },
  }, calls);
  const state = await runBatch(
    [row('HD_1audio.json'), row('4K_1audio.json')],
    deps({ generate }),
  );
  assert.deepEqual(state.rows.map((item) => item.status), ['success', 'failed']);
  assert.equal(state.rows[1].failure.phase, 'generation');
  assert.match(state.rows[1].failure.message, /Failed to load template/);

  const retried = await retryFailedRows(state, deps({ generate }));
  assert.deepEqual(retried.rows.map((item) => item.status), ['success', 'success']);
  assert.equal(retried.rows[1].attempts, 2);
  assert.deepEqual(calls, ['HD_1audio.json', '4K_1audio.json', '4K_1audio.json']);
});

test('Business: pre-generation validation separates errors from warnings', () => {
  const catalog = makeCatalog([
    entry('HD_1audio.json', fixtures['HD_1audio.json']),
    entry('Off.json', fixtures['HD_1audio.json'], { enabled: false }),
    entry('Bad.json', fixtures['HD_1audio.json'], { validationStatus: 'invalid' }),
    entry('Ateme.json', fixtures['HD_1audio.json'], { configuratorCompatible: false }),
    entry('4K_1audio.json', fixtures['4K_1audio.json']),
  ]);
  const state = createBatchState([
    row('HD_1audio.json'),
    row('Missing.json', { ipOutput: '18' }),
    row('Off.json', { ipOutput: '48' }),
    row('Bad.json', { ipOutput: '49' }),
    row('Ateme.json', { ipOutput: '50' }),
    row('HD_1audio.json', { site: 'DN' }),
    row('HD_1audio.json', { site: 'HCM', ipType: 'Other' }),
    row('HD_1audio.json', { site: 'HCM', ipOutput: '27' }),
    row('HD_1audio.json', { site: 'HCM', ipOutput: '18', logo: 'unknown.png', logoPosition: 'middle' }),
    { template: '', site: '', ipType: '', ipOutput: '' },
    row('HD_1audio.json', { site: 'HCM', ipOutput: '48', logoPosition: 'top-left' }),
    row('4K_1audio.json', { site: 'HCM', ipOutput: '49' }),
  ], { catalog, ipMappingRules: syntheticRules });

  assert.deepEqual(issueCodes(state, 0), []);
  assert.deepEqual(issueCodes(state, 1), ['error:TEMPLATE_NOT_FOUND']);
  assert.deepEqual(issueCodes(state, 2), ['error:TEMPLATE_DISABLED']);
  assert.deepEqual(issueCodes(state, 3), ['error:TEMPLATE_INVALID']);
  assert.deepEqual(issueCodes(state, 4), ['error:TEMPLATE_NOT_CONFIGURATOR_COMPATIBLE']);
  assert.deepEqual(issueCodes(state, 5), ['error:SITE_INVALID']);
  assert.deepEqual(issueCodes(state, 6), ['error:IP_TYPE_INVALID']);
  assert.deepEqual(issueCodes(state, 7), ['error:IP_OUTPUT_NOT_ALLOWED']);
  assert.deepEqual(issueCodes(state, 8), ['error:LOGO_INVALID', 'error:LOGO_POSITION_INVALID']);
  assert.deepEqual(
    issueCodes(state, 9).sort(),
    ['error:FIELD_INVALID', 'error:FIELD_INVALID', 'error:FIELD_INVALID', 'error:FIELD_INVALID'],
  );
  assert.deepEqual(issueCodes(state, 10), ['warning:LOGO_POSITION_WITHOUT_LOGO']);
  assert.deepEqual(issueCodes(state, 11), ['error:IP_OUTPUT_NOT_IN_VALUE_MAP']);
  assert.deepEqual(
    state.rows.map((item) => item.status),
    ['pending', ...Array(8).fill('failed'), 'failed', 'pending', 'failed'],
  );
  assert.equal(state.rows[10].status, 'pending', 'warnings never block generation');
});

test('Business: missing IP mapping for a site is an error and unknown options are not auto-corrected', () => {
  const rules = structuredClone(syntheticRules);
  delete rules.IPTV_4K.rules[0].site_outputs.HCM;
  const state = createBatchState(
    [row('HD_1audio.json', { site: 'HCM' }), row('HD_1audio.json', { site: 'hn' })],
    { catalog: baseCatalog, ipMappingRules: rules },
  );
  assert.deepEqual(issueCodes(state, 0), ['error:IP_MAPPING_MISSING']);
  assert.deepEqual(issueCodes(state, 1), ['error:SITE_INVALID']);
  assert.equal(state.rows[1].input.site, 'hn');

  const noDrm = createBatchState(
    [row('HD_1audio.json', { ipType: 'DRM', ipOutput: '27' })],
    { catalog: baseCatalog, ipMappingRules: { IPTV: syntheticRules.IPTV } },
  );
  assert.deepEqual(issueCodes(noDrm, 0), ['error:IP_MAPPING_MISSING']);
});

test('Business: duplicate filenames and row ids block every involved row', () => {
  const state = createBatchState([
    row('HD_1audio.json'),
    row('HD_1audio.json', { ipType: 'DRM' }),
    row('HD_1audio.json', { site: 'HCM' }),
    { ...row('4K_1audio.json'), rowId: 'same' },
    { ...row('4K_1audio.json', { ipOutput: '18' }), rowId: 'same' },
  ], { catalog: baseCatalog, ipMappingRules: syntheticRules });

  assert.ok(issueCodes(state, 0).includes('error:FILENAME_DUPLICATE'));
  assert.ok(issueCodes(state, 1).includes('error:FILENAME_DUPLICATE'));
  assert.deepEqual(state.rows[0].issues.find((issue) => issue.code === 'FILENAME_DUPLICATE').relatedRowIds, ['row-2']);
  assert.ok(!issueCodes(state, 2).includes('error:FILENAME_DUPLICATE'));
  assert.ok(issueCodes(state, 3).includes('error:DUPLICATE_ROW_ID'));
  assert.deepEqual(state.rows.map((item) => item.status), ['failed', 'failed', 'pending', 'failed', 'failed']);

  const caseInsensitive = createBatchState(
    [row('HD_1audio.json'), row('hd_1audio.json')],
    { catalog: makeCatalog([entry('HD_1audio.json', fixtures['HD_1audio.json']), entry('hd_1audio.json', fixtures['HD_1audio.json'])]), ipMappingRules: syntheticRules },
  );
  assert.ok(issueCodes(caseInsensitive, 0).includes('error:FILENAME_DUPLICATE'));
});

test('Business: overlapping multicast outputs are warnings scoped by site and interface', async () => {
  const output = (url, networkInterface) => [{
    Name: 'Synthetic_H264',
    Outputs: [[{ Outputs: [{ Url: url, ...(networkInterface ? { Interface: networkInterface } : {}) }] }]],
  }];
  const catalog = makeCatalog(['A.json', 'B.json', 'C.json'].map((name) => entry(name, output('udp://203.0.113.1:1000', 'x'))));
  const generate = stubGenerate({
    'A.json': () => JSON.stringify(output('udp://203.0.113.1:1000', 'vlan-1')),
    'B.json': () => JSON.stringify(output('udp://203.0.113.1:1000', 'vlan-1')),
    'C.json': () => JSON.stringify(output('udp://203.0.113.1:1000', 'vlan-2')),
  });

  const state = await runBatch([
    row('A.json', { ipOutput: '17' }),
    row('B.json', { ipOutput: '18' }),
    row('C.json', { ipOutput: '48' }),
    row('A.json', { site: 'HCM', ipOutput: '49' }),
  ], { catalog, ipMappingRules: syntheticRules, generate });

  assert.deepEqual(state.rows.map((item) => item.status), Array(4).fill('success'));
  assert.deepEqual(issueCodes(state, 0), ['warning:OUTPUT_ENDPOINT_OVERLAP']);
  assert.deepEqual(issueCodes(state, 1), ['warning:OUTPUT_ENDPOINT_OVERLAP']);
  assert.deepEqual(state.rows[0].issues[0].relatedRowIds, ['row-2']);
  assert.deepEqual(issueCodes(state, 2), [], 'different interface is another network domain');
  assert.deepEqual(issueCodes(state, 3), [], 'different site is another network domain');
  assert.equal(getBatchCounts(state).errors, 0);

  const missingInterface = await runBatch([row('A.json'), row('B.json', { ipOutput: '18' })], {
    catalog,
    ipMappingRules: syntheticRules,
    generate: stubGenerate({
      'A.json': output('udp://203.0.113.1:1000'),
      'B.json': output('udp://203.0.113.1:1000', 'vlan-9'),
    }),
  });
  assert.deepEqual(issueCodes(missingInterface, 0), ['warning:OUTPUT_ENDPOINT_OVERLAP']);
});

test('Business: same site and IP output on different templates is flagged before generation as a warning', () => {
  const state = createBatchState(
    [row('HD_1audio.json'), row('4K_1audio.json'), row('EPL_HD_1audio.json', { ipOutput: '18' })],
    { catalog: baseCatalog, ipMappingRules: syntheticRules },
  );
  assert.deepEqual(issueCodes(state, 0), ['warning:SAME_SITE_IP_OUTPUT']);
  assert.deepEqual(issueCodes(state, 1), ['warning:SAME_SITE_IP_OUTPUT']);
  assert.deepEqual(issueCodes(state, 2), []);
  assert.deepEqual(state.rows.map((item) => item.status), Array(3).fill('pending'));
});

test('Business: new, removed, disabled and modified templates are reflected per batch', async () => {
  const added = singleJobFixture([`udp://${testOutputIp}:30120`], 'Brand_New_H264');
  const generate = stubGenerate({ 'New.json': added, 'HD_1audio.json': fixtures['HD_1audio.json'] });

  const withNew = makeCatalog([...baseCatalog.entries, entry('New.json', added, { templateRevision: 4, contentHash: 'new-hash' })]);
  const created = await runBatch([row('New.json'), row('HD_1audio.json')], { catalog: withNew, ipMappingRules: syntheticRules, generate });
  assert.deepEqual(created.rows.map((item) => item.status), ['success', 'success']);
  assert.equal(created.rows[0].result.template.templateRevision, 4);
  assert.equal(created.rows[0].result.template.contentHash, 'new-hash');

  const removed = makeCatalog(baseCatalog.entries.filter((item) => item.filename !== 'HD_1audio.json'));
  const afterRemoval = await retryFailedRows(
    await runBatch([row('HD_1audio.json')], { catalog: removed, ipMappingRules: syntheticRules, generate }),
    { catalog: removed, ipMappingRules: syntheticRules, generate },
  );
  assert.equal(afterRemoval.rows[0].status, 'failed');
  assert.deepEqual(issueCodes(afterRemoval), ['error:TEMPLATE_NOT_FOUND']);

  const disabled = makeCatalog(baseCatalog.entries.map((item) => item.filename === 'HD_1audio.json' ? { ...item, enabled: false } : item));
  const failed = await runBatch([row('HD_1audio.json')], { catalog: disabled, ipMappingRules: syntheticRules, generate });
  const restored = await retryFailedRows(failed, { catalog: baseCatalog, ipMappingRules: syntheticRules, generate });
  assert.equal(failed.rows[0].status, 'failed');
  assert.equal(restored.rows[0].status, 'success', 'retry validates against the current catalog');

  const twoJobs = multiJobFixture([`udp://${testOutputIp}:30120`]);
  const modified = makeCatalog([entry('HD_1audio.json', twoJobs, { templateRevision: 2, contentHash: 'changed' })]);
  const changedOutput = await runBatch([row('HD_1audio.json')], {
    catalog: modified,
    ipMappingRules: syntheticRules,
    generate: stubGenerate({ 'HD_1audio.json': twoJobs }),
  });
  assert.equal(changedOutput.rows[0].status, 'success');
  assert.equal(changedOutput.rows[0].result.jobCount, 2);
  assert.equal(changedOutput.rows[0].result.template.templateRevision, 2);
});

test('Business: output missing a Job or codec fails the row instead of exporting incomplete JSON', async () => {
  const twoJobs = multiJobFixture([`udp://${testOutputIp}:30120`]);
  const catalog = makeCatalog([
    entry('EPL_HD_1audio.json', twoJobs),
    entry('HD_1audio.json', singleJobFixture(undefined, 'Synthetic_H264_H265')),
  ]);
  const state = await runBatch([row('EPL_HD_1audio.json'), row('HD_1audio.json', { ipOutput: '18' }), row('EPL_HD_1audio.json', { site: 'HCM' }), row('EPL_HD_1audio.json', { ipOutput: '48' })], {
    catalog,
    ipMappingRules: syntheticRules,
    generate: async (values) => {
      if (values.ipOutput === '17' && values.site === 'HN') return JSON.stringify(twoJobs.slice(0, 1));
      if (values.ipOutput === '18') return JSON.stringify(singleJobFixture(undefined, 'Synthetic_H264'));
      if (values.site === 'HCM') return 'not json';
      return JSON.stringify(twoJobs);
    },
  });

  assert.deepEqual(state.rows.map((item) => item.status), ['failed', 'failed', 'failed', 'success']);
  assert.equal(state.rows[0].failure.phase, 'integrity');
  assert.deepEqual(issueCodes(state, 0), ['error:JOB_COUNT_MISMATCH']);
  assert.deepEqual(issueCodes(state, 1), ['error:CODEC_MISSING']);
  assert.deepEqual(issueCodes(state, 2), ['error:OUTPUT_INVALID']);
  assert.equal(state.rows[0].result, undefined);
  assert.deepEqual(state.rows[3].result.codecs, ['H264', 'H265']);
});

test('Business: batch size, concurrency and output budget are bounded and Pending rows resume', async () => {
  await assert.rejects(async () => runBatch([], deps()), BatchLimitError);
  await assert.rejects(
    async () => runBatch(Array.from({ length: BATCH_LIMITS.maxRowsPerBatch + 1 }, () => row('HD_1audio.json')), deps()),
    BatchLimitError,
  );
  assert.throws(() => createBatchState([row('HD_1audio.json'), row('4K_1audio.json')], deps(), { maxRows: 1 }), BatchLimitError);

  let active = 0;
  let peak = 0;
  const inputs = ['17', '18', '48', '49', '50', '51', '52', '53'].map((ipOutput) => row('HD_1audio.json', { ipOutput }));
  const statuses = [];
  const generate = async () => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active -= 1;
    return JSON.stringify(fixtures['HD_1audio.json']);
  };
  const state = await runBatch(inputs, deps({ generate }), {
    concurrency: 99,
    maxOutputBytes: Infinity,
    onRowUpdate: (item) => statuses.push(item.status),
  });
  assert.equal(peak, BATCH_LIMITS.maxConcurrency);
  assert.equal(getBatchCounts(state).success, 8);
  assert.ok(statuses.includes('processing') && statuses.includes('success'));

  const size = state.rows[0].result.byteLength;
  const budgeted = await runBatch(inputs, deps({ generate }), { concurrency: 1, maxOutputBytes: size * 2 });
  assert.equal(getBatchCounts(budgeted).success, 2);
  assert.equal(getBatchCounts(budgeted).pending, 6);
  const resumed = await resumePendingRows(budgeted, deps({ generate }), { maxOutputBytes: Infinity });
  assert.equal(getBatchCounts(resumed).success, 8);
  assert.equal(resumed.rows[0].attempts, 1);
});

test('Business: batch exports contain only successful JSON, summaries without content, and a valid ZIP', async () => {
  const state = await withFixtures(fixtures, () => runBatch([
    row('HD_1audio.json'),
    row('=HYPERLINK("x")', { ipOutput: '18' }),
    row('EPL_HD_1audio.json', { site: 'HCM' }),
  ], deps()));

  const files = listDownloadableFiles(state);
  assert.deepEqual(files.map((file) => file.filename), ['HN_HD_1audio_17.json', 'EPL_HCM_EPL_HD_1audio_17.json']);

  const summary = buildBatchSummary(state);
  assert.deepEqual(summary.counts, { total: 3, pending: 0, processing: 0, success: 2, failed: 1, errors: 2, warnings: 0 });
  const summaryJson = buildBatchSummaryJson(state);
  assert.ok(!summaryJson.includes('Synthetic_H264') && !summaryJson.includes(testOutputIp), 'no generated content in summary');

  const csv = buildBatchSummaryCsv(state).split('\r\n');
  assert.equal(csv.length, 4);
  assert.match(csv[0], /^"Row","Status"/);
  assert.ok(csv[2].includes(`"'=HYPERLINK(""x"")"`), 'formula injection is neutralized');

  const zip = readZip(buildBatchZip(state));
  assert.deepEqual(Object.keys(zip), [...files.map((file) => file.filename), 'batch-summary.json', 'batch-summary.csv']);
  assert.equal(zip['HN_HD_1audio_17.json'], files[0].content);
  assert.equal(zip['batch-summary.json'], summaryJson);

  assert.throws(() => createZipArchive([{ name: 'a.json', content: '1' }, { name: 'A.json', content: '2' }]), /Duplicate/);
  assert.throws(() => createZipArchive([{ name: '../a.json', content: '1' }]), /Unsafe/);
  assert.throws(() => createZipArchive([{ name: 'a/b/c.json', content: '1' }]), /Unsafe/);
  assert.throws(() => createZipArchive([{ name: '/a.json', content: '1' }]), /Unsafe/);
  assert.throws(() => createZipArchive([{ name: 'dir\\a.json', content: '1' }]), /Unsafe/);
  assert.deepEqual(Object.keys(readZip(createZipArchive([{ name: 'HN/a.json', content: '1' }]))), ['HN/a.json']);
});

test('Business: batch server actions reject malformed and oversized requests without generating', async () => {
  assert.deepEqual(await validateBatch('nope'), { ok: false, message: 'Batch rows are malformed.' });
  assert.deepEqual(await generateBatchChunk([1]), { ok: false, message: 'Batch rows are malformed.' });
  const oversized = await generateBatchChunk(
    Array.from({ length: BATCH_LIMITS.maxRowsPerRequest + 1 }, () => row('HD_1audio.json')),
  );
  assert.equal(oversized.ok, false);
  assert.match(oversized.message, /limited to 5 rows/);
  const empty = await validateBatch([]);
  assert.equal(empty.ok, false);
});

function sanitizeTemplate(value, key = '') {
  if (Array.isArray(value)) return value.map((item) => sanitizeTemplate(item));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([childKey, childValue]) => [childKey, sanitizeTemplate(childValue, childKey)]),
    );
  }
  if (typeof value === 'string') {
    if (key === 'Url') return `udp://${testIp}:5000`;
    if (key === 'Name') return 'Synthetic_H264';
    if (key === 'FileName') return 'synthetic-logo.png';
    if (key === 'Interface') return 'synthetic-interface';
    return 'synthetic-value';
  }
  if (typeof value === 'number') return 1;
  if (typeof value === 'boolean') return key === 'Enable' ? value : false;
  return value;
}

async function readLiveTemplates() {
  const index = JSON.parse(await readFile(path.join(templatesDirectory, 'index.json'), 'utf8'));
  const eligible = index.entries.filter((item) => item.enabled && item.validationStatus === 'valid' && item.configuratorCompatible);
  const contents = {};
  for (const item of eligible) {
    contents[item.filename] = JSON.parse(await readFile(path.join(templatesDirectory, ...item.filename.split('/')), 'utf8'));
  }
  return { index, eligible, contents };
}

test('Live template: batch output keeps every Job and H264/H265 codec and equals single generation', async () => {
  const { index, eligible, contents } = await readLiveTemplates();
  assert.ok(eligible.length > 0);
  const inputs = eligible.flatMap((item) => [
    row(item.filename),
    row(item.filename, { site: 'HCM' }),
    row(item.filename, { ipType: 'DRM', ipOutput: '27' }),
  ]);

  for (let start = 0; start < inputs.length; start += BATCH_LIMITS.maxRowsPerBatch) {
    const chunk = inputs.slice(start, start + BATCH_LIMITS.maxRowsPerBatch);
    const state = await withFixtures(contents, () => runBatch(
      chunk,
      { catalog: index, ipMappingRules: syntheticRules, generate: generateJson },
      { maxOutputBytes: Infinity },
    ));
    for (const item of state.rows) {
      assert.equal(item.status, 'success', `${item.input.template}: ${item.failure?.message}`);
      const catalogEntry = index.entries.find((candidate) => candidate.filename === item.input.template);
      assert.equal(item.result.jobCount, catalogEntry.jobCount);
      assert.deepEqual(item.result.codecs, catalogEntry.detectedCodecs);
      const single = await withFixtures(contents, () => generateJson({ ...item.input }));
      assert.equal(item.result.content, single, `${item.input.template} ${item.input.site} ${item.input.ipType}`);
    }
  }
});

test('Live template: batch output matches the approved Golden Master hash for every catalog template', async () => {
  const { eligible, contents } = await readLiveTemplates();
  const baseline = JSON.parse(await readFile(goldenPath, 'utf8'));
  const sanitized = Object.fromEntries(
    Object.entries(contents).map(([filename, content]) => [filename, sanitizeTemplate(content)]),
  );
  const catalog = makeCatalog(eligible.map((item) => entry(item.filename, sanitized[item.filename])));

  const covered = eligible.filter((item) => baseline.cases[`catalog/${item.filename}`]);
  assert.ok(covered.length > 0);
  const state = await withFixtures(sanitized, () => runBatch(
    covered.slice(0, BATCH_LIMITS.maxRowsPerBatch).map((item) => row(item.filename)),
    { catalog, ipMappingRules: syntheticRules, generate: generateJson },
    { maxOutputBytes: Infinity },
  ));

  for (const item of state.rows) {
    assert.equal(item.status, 'success', `${item.input.template}: ${item.failure?.message}`);
    assert.equal(
      sha256(item.result.content),
      baseline.cases[`catalog/${item.input.template}`],
      `${item.input.template} differs from the approved Golden Master`,
    );
  }
});
