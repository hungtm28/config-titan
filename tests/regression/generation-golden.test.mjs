import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createRequire } from 'node:module';
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

globalThis.AsyncLocalStorage = AsyncLocalStorage;

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const templatesDirectory = path.join(root, 'public', 'templates');
const goldenPath = path.join(root, 'tests', 'fixtures', 'generation-golden.json');
const baselineCommit = '7747096abb1ea41ea2e23ff32ab48ada2ab7d5ec';
const testIp = '192.0.2.254';
const testOutputIp = '192.0.2.10';

const syntheticRules = {
  IPTV_4K: {
    name: 'IPTV_4K',
    rules: [{
      input_pattern: '192.0.2.',
      port: 30120,
      valueMap: { '17': '117' },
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
      valueMap: { '17': '217' },
      url: '203.0.113.{{mapped_value}}:9443',
      vlan: 'test-drm',
    }],
  },
  CaptureLogo: {
    name: 'CaptureLogo',
    rules: [{
      templateCodec: 'H264',
      templateVariant: 'A',
      input_patterns: ['192.0.2.'],
      port: 3333,
      valueMap: { '17': '137' },
      site_outputs: {
        HN: { url: '198.51.100.{{mapped_value}}:3333', vlan: 'test-logo' },
        HCM: { url: '203.0.113.{{mapped_value}}:3333', vlan: 'test-logo' },
      },
    }],
  },
  CaptureNoLogo: {
    name: 'CaptureNoLogo',
    rules: [{
      templateCodec: 'H265',
      templateVariant: 'B',
      input_patterns: ['192.0.2.'],
      port: 4444,
      valueMap: { '17': '147' },
      site_outputs: {
        HN: { url: '198.51.100.{{mapped_value}}:4444', vlan: 'test-no-logo' },
        HCM: { url: '203.0.113.{{mapped_value}}:4444', vlan: 'test-no-logo' },
      },
    }],
  },
  Mono: {
    name: 'Mono',
    rules: [{
      templateCodec: 'H264',
      templateVariant: 'A',
      input_patterns: ['192.0.2.'],
      port: 6000,
      valueMap: { '17': '157' },
      site_outputs: {
        HN: { url: '198.51.100.{{mapped_value}}:6000', vlan: 'test-mono' },
        HCM: { url: '203.0.113.{{mapped_value}}:6000', vlan: 'test-mono' },
      },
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
const { compareFiles } = require('../../src/lib/compare-actions.ts');
require('node:module')._load = originalLoad;

function sanitizeTemplate(value, key = '') {
  if (Array.isArray(value)) return value.map((item) => sanitizeTemplate(item));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([childKey, childValue]) => [
        childKey,
        sanitizeTemplate(childValue, childKey),
      ]),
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

function makeSyntheticTemplate(name, urls) {
  return [{
    Name: name,
    Input: [{ IPInputList: [{ Url: `udp://${testIp}:5000` }] }],
    Device: {
      Template: {
        Name: name,
        Tracks: {
          VideoTracks: [{
            Variants: [{
              LogoInsertions: [{
                Enable: true,
                FileName: 'synthetic-logo.png',
                Left: 1,
                Top: 2,
              }],
            }],
          }],
        },
        FormatConfigurations: [{
          Type: 'Multi TS',
          TSMuxer: {
            Profiles: [{
              TracksMapping: { VideoTrackList: [{ VariantIdx: 0 }] },
            }],
          },
        }],
      },
    },
    Outputs: [urls.map((url) => ({
      Outputs: [{ Url: url, Interface: 'synthetic-interface' }],
    }))],
  }];
}

function generationValues(template, overrides = {}) {
  return {
    template,
    site: 'HN',
    ipType: 'NonDRM',
    ipOutput: '17',
    logo: '',
    logoPosition: '',
    ...overrides,
  };
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

async function generateWithFixture(templateName, fixture, values) {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify(fixture), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  try {
    return await workAsyncStorage.run(
      { route: '/regression' },
      () => workUnitAsyncStorage.run(
        {
          type: 'request',
          headers: new Headers({ host: 'baseline.invalid' }),
        },
        () => generateJson({ ...values, template: templateName }),
      ),
    );
  } finally {
    globalThis.fetch = previousFetch;
  }
}

async function compareWithFixture(templateName, fixture, userFileContent) {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify(fixture), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  try {
    return await workAsyncStorage.run(
      { route: '/regression' },
      () => workUnitAsyncStorage.run(
        {
          type: 'request',
          headers: new Headers({ host: 'baseline.invalid' }),
        },
        () => compareFiles(userFileContent, templateName),
      ),
    );
  } finally {
    globalThis.fetch = previousFetch;
  }
}

async function getCaseHashes() {
  const index = JSON.parse(await readFile(path.join(templatesDirectory, 'index.json'), 'utf8'));
  const hashes = {};

  for (const templateName of index.templates) {
    const directoryEntries = await readdir(templatesDirectory);
    const actualName = directoryEntries.find(
      (entry) => entry.toLowerCase() === templateName.toLowerCase(),
    );
    if (!actualName) throw new Error(`Missing template file for catalog entry: ${templateName}`);

    const rawTemplate = JSON.parse(
      await readFile(path.join(templatesDirectory, actualName), 'utf8'),
    );
    const fixture = sanitizeTemplate(rawTemplate);
    const output = await generateWithFixture(
      templateName,
      fixture,
      generationValues(templateName),
    );
    hashes[`catalog/${templateName}`] = sha256(output);
  }

  const mappingCases = [
    {
      id: 'mapping/iptv-4k/hn',
      template: '4K_1audio.json',
      url: `udp://${testOutputIp}:30120`,
      expectedUrl: 'udp://198.51.100.117:30120',
      expectedInterface: 'test-hn',
    },
    {
      id: 'mapping/iptv-4k/hcm',
      template: '4K_1audio.json',
      url: `udp://${testOutputIp}:30120`,
      expectedUrl: 'udp://203.0.113.117:30120',
      expectedInterface: 'test-hcm',
      site: 'HCM',
    },
    {
      id: 'mapping/iptv/hn',
      template: 'HD_1audio.json',
      url: 'udp://198.51.100.10:30120',
      expectedUrl: 'udp://203.0.113.17:30120',
      expectedInterface: 'test-hn',
    },
    {
      id: 'mapping/ott/hcm',
      template: 'HD_1audio.json',
      url: 'udp://203.0.113.10:5000',
      expectedUrl: 'udp://198.51.100.17:5000',
      expectedInterface: 'test-hcm',
      site: 'HCM',
    },
    {
      id: 'mapping/drm-direct',
      template: 'HD_1audio.json',
      url: `udp://${testOutputIp}:9000`,
      expectedUrl: 'udp://203.0.113.217:9443',
      expectedInterface: 'test-drm',
      ipType: 'DRM',
    },
    {
      id: 'mapping/capture-logo',
      template: 'EPL_4KA_1audio.json',
      url: `udp://${testOutputIp}:3333`,
      expectedUrl: 'udp://198.51.100.137:3333',
      expectedInterface: 'test-logo',
      name: 'Synthetic_H264_A',
    },
    {
      id: 'mapping/capture-no-logo',
      template: 'EPL_4KB_1audio.json',
      url: `udp://${testOutputIp}:4444`,
      expectedUrl: 'udp://198.51.100.147:4444',
      expectedInterface: 'test-no-logo',
      name: 'Synthetic_H265_B',
    },
    {
      id: 'mapping/mono',
      template: 'EPL_4KA_1audio.json',
      url: `udp://${testOutputIp}:6000`,
      expectedUrl: 'udp://198.51.100.157:6000',
      expectedInterface: 'test-mono',
      name: 'Synthetic_H264_A',
    },
    {
      id: 'mapping/unmatched-preserved',
      template: 'HD_1audio.json',
      url: 'udp://192.0.2.10:7777',
      expectedUrl: 'udp://192.0.2.10:7777',
      expectedInterface: 'synthetic-interface',
    },
  ];

  for (const mappingCase of mappingCases) {
    const fixture = makeSyntheticTemplate(
      mappingCase.name || 'Synthetic_H264',
      [mappingCase.url],
    );
    const output = await generateWithFixture(
      mappingCase.template,
      fixture,
      generationValues(mappingCase.template, {
        site: mappingCase.site || 'HN',
        ipType: mappingCase.ipType || 'NonDRM',
      }),
    );
    const generated = JSON.parse(output)[0].Outputs[0][0].Outputs[0];
    assert.equal(generated.Url, mappingCase.expectedUrl, mappingCase.id);
    assert.equal(generated.Interface, mappingCase.expectedInterface, mappingCase.id);
    hashes[mappingCase.id] = sha256(output);
  }

  for (const codec of ['H264', 'H265']) {
    for (const site of ['HN', 'HCM']) {
      for (const ipType of ['NonDRM', 'DRM']) {
        const template = codec === 'H264' ? 'EPL_4KA_1audio.json' : 'EPL_4KB_1audio.json';
        const fixture = makeSyntheticTemplate(
          `Synthetic_${codec}`,
          [`udp://${testIp}.10:30120`],
        );
        const output = await generateWithFixture(
          template,
          fixture,
          generationValues(template, {
            site,
            ipType,
            logo: 'synthetic-selected-logo.png',
            logoPosition: 'top-right',
          }),
        );
        const generated = JSON.parse(output)[0];
        assert.ok(generated.Name.endsWith(`_${codec}`));
        hashes[`selection/${codec}/${site}/${ipType}`] = sha256(output);
      }
    }
  }

  for (const logoPosition of ['top-right', 'bottom-right', 'top-left', 'bottom-left', 'epl']) {
    const template = 'HD_1audio.json';
    const fixture = makeSyntheticTemplate('Synthetic_H264', [`udp://${testIp}.10:30120`]);
    const output = await generateWithFixture(
      template,
      fixture,
      generationValues(template, {
        logo: 'synthetic-selected-logo.png',
        logoPosition,
      }),
    );
    const generated = JSON.parse(output)[0];
    const logo = generated.Device.Template.Tracks.VideoTracks[0].Variants[0].LogoInsertions[0];
    assert.equal(logo.FileName, 'synthetic-selected-logo.png');
    assert.deepEqual(
      { Left: logo.Left, Top: logo.Top },
      {
        'top-right': { Left: 830, Top: 60 },
        'bottom-right': { Left: 830, Top: 858 },
        'top-left': { Left: 72, Top: 60 },
        'bottom-left': { Left: 72, Top: 858 },
        epl: { Left: 836, Top: 810 },
      }[logoPosition],
    );
    hashes[`logo/${logoPosition}`] = sha256(output);
  }

  return hashes;
}

test('JSON generation matches the sanitized Golden Master baseline', async () => {
  const actual = await getCaseHashes();
  const updateRequested = process.env.UPDATE_GENERATION_GOLDEN === '1';

  if (updateRequested) {
    const manifest = {
      baselineCommit,
      fixturePolicy: 'Template values sanitized in memory; mapping tests use TEST-NET synthetic rules; only output hashes are stored.',
      cases: actual,
    };
    await mkdir(path.dirname(goldenPath), { recursive: true });
    await writeFile(goldenPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    assert.ok(Object.keys(actual).length > 0);
    return;
  }

  const expected = JSON.parse(await readFile(goldenPath, 'utf8'));
  assert.equal(expected.baselineCommit, baselineCommit);
  assert.deepEqual(actual, expected.cases);
});

test('mapping rule catalog retains its existing rule groups', async () => {
  const productionRules = JSON.parse(
    await readFile(path.join(root, 'src', 'lib', 'ip-mapping-rules.json'), 'utf8'),
  );
  assert.deepEqual(
    Object.keys(productionRules).sort(),
    ['CaptureLogo', 'CaptureNoLogo', 'DRM', 'IPTV', 'IPTV_4K', 'Mono', 'OTT'].sort(),
  );
  for (const group of Object.values(productionRules)) {
    assert.ok(Array.isArray(group.rules));
    assert.ok(group.rules.length > 0);
  }
});

test('Compare JSON reports unchanged and nested updated values', async () => {
  const templateName = 'HD_1audio.json';
  const fixture = makeSyntheticTemplate('Synthetic_H264', [`udp://${testIp}.10:30120`]);
  const originalContent = JSON.stringify(fixture);
  const unchanged = await compareWithFixture(templateName, fixture, originalContent);
  assert.deepEqual(unchanged, []);

  const changedFixture = JSON.parse(originalContent);
  changedFixture[0].Name = 'Synthetic_H264_Updated';
  const changes = await compareWithFixture(
    templateName,
    fixture,
    JSON.stringify(changedFixture),
  );
  assert.ok(changes.some((line) => line === '- Name:'));
  assert.ok(changes.some((line) => line.includes('"Synthetic_H264"')));
  assert.ok(changes.some((line) => line.includes('"Synthetic_H264_Updated"')));
});

test('all catalog entries exactly match existing template filenames', async () => {
  const index = JSON.parse(await readFile(path.join(templatesDirectory, 'index.json'), 'utf8'));
  const files = await readdir(templatesDirectory);
  for (const templateName of index.templates) {
    assert.ok(files.includes(templateName), `Catalog filename mismatch: ${templateName}`);
    assert.doesNotThrow(
      () => JSON.parse(require('node:fs').readFileSync(path.join(templatesDirectory, templateName), 'utf8')),
      `Invalid template JSON: ${templateName}`,
    );
  }
  assert.equal(index.templates.length, 18);
});

test('current App Router pages remain present', async () => {
  const currentRoutes = [
    'page.tsx',
    'configurator/page.tsx',
    'compare/page.tsx',
    'audit/page.tsx',
    'ateme/page.tsx',
  ];
  for (const routeFile of currentRoutes) {
    await readFile(path.join(root, 'src', 'app', routeFile), 'utf8');
  }
});
