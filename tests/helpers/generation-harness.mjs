// Shared harness for Batch tests: loads the shared generation function with synthetic
// IP Mapping and provides synthetic template fixtures. No operational data is used.
import { AsyncLocalStorage } from 'node:async_hooks';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

globalThis.AsyncLocalStorage = AsyncLocalStorage;

const require = createRequire(import.meta.url);
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const testIp = '192.0.2.254';
export const testOutputIp = '192.0.2.10';
export const testSecondOutputIp = '192.0.2.11';

const options = require('../../src/lib/configurator-options.ts');

function identityMap(values) {
  return Object.fromEntries(values.map((value) => [value, value]));
}

/** Synthetic rules whose value maps cover every Configurator IP Output, with per-site outputs. */
export function makeSyntheticRules() {
  const nonDrm = identityMap(options.getIpOutputValues('NonDRM'));
  const drm = identityMap(options.getIpOutputValues('DRM'));
  return {
    IPTV_4K: {
      name: 'IPTV_4K',
      rules: [{
        input_pattern: '192.0.2.',
        port: 30120,
        valueMap: nonDrm,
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
      rules: [
        {
          site: 'HN',
          input_pattern_prefix: '192.0.2.',
          port: 9000,
          valueMap: { ...drm },
          url: '198.51.100.{{mapped_value}}:9443',
          vlan: 'test-hn-drm',
        },
        {
          site: 'HCM',
          input_pattern_prefix: '192.0.2.',
          port: 9000,
          valueMap: { ...drm },
          url: '203.0.113.{{mapped_value}}:9443',
          vlan: 'test-hcm-drm',
        },
      ],
    },
  };
}

export const syntheticRules = makeSyntheticRules();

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
export const { generateJson } = require('../../src/lib/actions.ts');
require('node:module')._load = originalLoad;

export function singleJobFixture(urls = [`udp://${testOutputIp}:30120`], name = 'Synthetic_H264') {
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

/** Two Jobs (H265 then H264) like the EPL templates; one output matches each mapping family. */
export function eplLikeFixture() {
  const urls = [`udp://${testOutputIp}:30120`, `udp://${testSecondOutputIp}:9000`];
  return [
    ...singleJobFixture(urls, 'EPL_4KA_Synthetic_H265'),
    ...singleJobFixture(urls, 'EPL_4KA_Synthetic_H264'),
  ];
}

export function codecsOf(document) {
  const text = JSON.stringify(document).toUpperCase();
  return ['H264', 'H265'].filter((codec) => text.includes(codec));
}

export function catalogEntry(filename, fixture, overrides = {}) {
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

export function makeCatalog(entries) {
  return {
    templates: entries.map((item) => item.filename),
    configuratorTemplates: entries.filter((item) => item.configuratorCompatible).map((item) => item.filename),
    entries,
  };
}

export async function withFixtures(fixtureMap, operation) {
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

/** Minimal ZIP reader that verifies CRC values; returns { entryName: text }. */
export function readZip(bytes) {
  const { crc32 } = require('../../src/lib/batch/zip.ts');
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
    const dataStart = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
    const data = bytes.subarray(dataStart, dataStart + size);
    assert.equal(crc32(data), crc);
    entries[name] = decoder.decode(data);
    cursor += 46 + nameLength;
  }
  return entries;
}
