import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';

import {
  catalogEntry,
  eplLikeFixture,
  generateJson,
  makeCatalog,
  makeSyntheticRules,
  readZip,
  root,
  syntheticRules,
  withFixtures,
} from '../helpers/generation-harness.mjs';

const require = createRequire(import.meta.url);
const options = require('../../src/lib/configurator-options.ts');
const { createBatchState, getBatchCounts, runBatch } = require('../../src/lib/batch/engine.ts');
const { BATCH_LIMITS } = require('../../src/lib/batch/limits.ts');
const {
  TARGET_SITE_OPTIONS,
  buildCombinationRows,
  buildZipFileName,
  resolveIpOutputs,
  splitLogicalBatches,
} = require('../../src/lib/batch/combinations.ts');
const { buildBatchSummaryCsv, buildBatchZip, listDownloadableFiles } = require('../../src/lib/batch/export.ts');
const {
  generatePendingRows,
  retryFailedRows,
  runAutomaticBatch,
  summarizePlan,
  validateRows,
} = require('../../src/lib/batch/workflow.ts');
const navigation = require('../../src/lib/navigation.ts');

const TEMPLATE = 'EPL_4KA_2audio.json';
const templateFixture = eplLikeFixture();
const fixtures = { [TEMPLATE]: templateFixture };
const catalog = makeCatalog([catalogEntry(TEMPLATE, templateFixture)]);

function makeServer({ rules = syntheticRules, beforeGenerate, engineOptions, generate = generateJson } = {}) {
  const log = { validate: [], generate: [] };
  const engineDeps = { catalog, ipMappingRules: rules, generate: (values) => generate(values) };
  return {
    log,
    engineDeps,
    deps: {
      validate: async (rows) => {
        log.validate.push(rows.length);
        return { ok: true, state: createBatchState(rows, engineDeps) };
      },
      generate: async (rows) => {
        log.generate.push(rows.map((row) => row.rowId));
        beforeGenerate?.(rows, log.generate.length);
        try {
          const state = await withFixtures(fixtures, () => runBatch(rows, engineDeps, {
            maxRows: BATCH_LIMITS.maxRowsPerRequest,
            ...engineOptions,
          }));
          return { ok: true, state };
        } catch (error) {
          return { ok: false, message: error.message };
        }
      },
    },
  };
}

function request(overrides = {}) {
  return { template: TEMPLATE, ipType: 'DRM', ipOutputs: [], targetSites: 'both', logo: '', logoPosition: '', ...overrides };
}

async function assertCompleteBatch(overrides, expectedSites, expectedOutputs) {
  const server = makeServer();
  const rows = buildCombinationRows(request(overrides));
  assert.equal(rows.length, expectedSites.length * expectedOutputs.length);
  const state = await runAutomaticBatch(rows, server.deps);

  assert.deepEqual(summarizePlan(state), {
    expectedFiles: rows.length, validCombinations: rows.length, invalidCombinations: 0, warningCount: 0,
  });
  assert.equal(getBatchCounts(state).success, rows.length);
  assert.ok(server.log.generate.every((ids) => ids.length <= BATCH_LIMITS.maxRowsPerRequest));
  assert.equal(server.log.generate.length, Math.ceil(rows.length / BATCH_LIMITS.maxRowsPerRequest));

  for (const row of state.rows) {
    const single = await withFixtures(fixtures, () => generateJson({ ...row.input }));
    assert.equal(row.result.content, single, `${row.input.site} ${row.input.ipOutput}`);
    assert.equal(row.result.filename, options.buildConfiguratorFilename(row.input));
    assert.equal(row.result.jobCount, 2);
    assert.deepEqual(row.result.codecs, ['H264', 'H265']);
  }

  const zip = readZip(buildBatchZip(state, { groupBySite: true }));
  const names = Object.keys(zip);
  for (const site of ['HN', 'HCM']) {
    const inSite = names.filter((name) => name.startsWith(`${site}/`));
    if (!expectedSites.includes(site)) {
      assert.deepEqual(inSite, []);
      continue;
    }
    assert.deepEqual(
      inSite.map((name) => name.slice(site.length + 1)).sort(),
      expectedOutputs.map((output) => options.buildConfiguratorFilename({ template: TEMPLATE, site, ipOutput: output })).sort(),
    );
    const ownInterface = site === 'HN' ? 'test-hn' : 'test-hcm';
    const otherInterface = site === 'HN' ? 'test-hcm' : 'test-hn';
    inSite.forEach((name) => {
      assert.ok(zip[name].includes(ownInterface), `${name} lacks its own site mapping`);
      // Non-DRM templates intentionally map a repeated URL with the other site's rule.
      if (request(overrides).ipType === 'DRM') assert.ok(!zip[name].includes(otherInterface), `${name} contains another site's mapping`);
    });
  }
  assert.deepEqual(names.filter((name) => !name.includes('/')).sort(), ['batch-summary.csv', 'batch-summary.json']);
  return { state, zip, server };
}

test('Business: DRM with all IP Outputs and both sites generates every combination', async () => {
  const outputs = options.getIpOutputValues('DRM');
  const { state } = await assertCompleteBatch({ ipType: 'DRM' }, ['HN', 'HCM'], outputs);
  assert.equal(state.rows.length, outputs.length * 2);
  assert.deepEqual(state.rows.map((row) => row.input.site), [
    ...Array(outputs.length).fill('HN'),
    ...Array(outputs.length).fill('HCM'),
  ]);
});

test('Business: Non-DRM with all IP Outputs and both sites generates every combination', async () => {
  const outputs = options.getIpOutputValues('NonDRM');
  assert.notDeepEqual(outputs, options.getIpOutputValues('DRM'));
  await assertCompleteBatch({ ipType: 'NonDRM' }, ['HN', 'HCM'], outputs);
});

test('Business: selected IP Outputs and target sites control the combinations', async () => {
  await assertCompleteBatch({ ipOutputs: ['31'] }, ['HN', 'HCM'], ['31']);
  await assertCompleteBatch({ ipOutputs: ['33', '31', '32', '31'] }, ['HN', 'HCM'], ['31', '32', '33']);
  await assertCompleteBatch({ ipType: 'NonDRM', ipOutputs: ['48', '17', '18'] }, ['HN', 'HCM'], ['17', '18', '48']);
  await assertCompleteBatch({ ipOutputs: ['31', '32'], targetSites: 'HN' }, ['HN'], ['31', '32']);
  const hcm = await assertCompleteBatch({ targetSites: 'HCM' }, ['HCM'], options.getIpOutputValues('DRM'));
  assert.ok(hcm.state.rows.every((row) => row.input.site === 'HCM'));
});

test('Business: IP Output options follow the IP Type and stale selections are reported, never dropped', () => {
  assert.deepEqual(options.getIpOutputValues('DRM'), [
    '27', '28', '30', '31', '32', '33', '34', '35', '37', '38', '100', '101', '5', '6', '73', '76', '77',
  ]);
  assert.deepEqual(options.getIpOutputValues('NonDRM'), [
    '17', '18', '48', '49', '50', '51', '52', '53', '54', '55', '56', '57', '58', '59', '203', '204',
  ]);
  assert.deepEqual(options.getIpOutputValues(''), []);
  assert.deepEqual(resolveIpOutputs('DRM', []), options.getIpOutputValues('DRM'));
  assert.deepEqual(resolveIpOutputs('DRM', undefined), options.getIpOutputValues('DRM'));
  assert.deepEqual(resolveIpOutputs('DRM', ['38', '27']), ['27', '38']);

  // A DRM selection carried over to Non-DRM is invalid: reported by validation, not generated.
  const state = createBatchState(
    buildCombinationRows(request({ ipType: 'NonDRM', ipOutputs: ['31', '17'], targetSites: 'HN' })),
    { catalog, ipMappingRules: syntheticRules },
  );
  assert.deepEqual(state.rows.map((row) => [row.input.ipOutput, row.status]), [['17', 'pending'], ['31', 'failed']]);
  assert.equal(state.rows[1].issues[0].code, 'IP_OUTPUT_NOT_ALLOWED');
});

test('Business: target sites, logical batches and ZIP names are derived without dropping rows', async () => {
  assert.deepEqual(TARGET_SITE_OPTIONS.map((option) => [option.value, option.sites]), [
    ['both', ['HN', 'HCM']], ['HN', ['HN']], ['HCM', ['HCM']],
  ]);
  assert.equal(buildZipFileName({ template: TEMPLATE, ipType: 'DRM', targetSites: 'both' }), 'EPL_4KA_2audio_DRM_DualSite.zip');
  assert.equal(buildZipFileName({ template: TEMPLATE, ipType: 'NonDRM', targetSites: 'HN' }), 'EPL_4KA_2audio_NonDRM_HNOnly.zip');
  assert.equal(buildZipFileName({ template: 'a b/c.json', ipType: 'DRM', targetSites: 'HCM' }), 'a_b_c_DRM_HCMOnly.zip');

  const rows = buildCombinationRows(request());
  const batches = splitLogicalBatches(rows, 10);
  assert.deepEqual(batches.map((batch) => batch.length), [10, 10, 10, 4]);
  assert.deepEqual(batches.flat(), rows);
  assert.equal(new Set(rows.map((row) => row.rowId)).size, rows.length);

  const server = makeServer();
  const state = await validateRows(rows, server.deps, { maxRowsPerBatch: 10 });
  assert.deepEqual(server.log.validate, [10, 10, 10, 4]);
  assert.deepEqual(state.rows.map((row) => row.index), rows.map((_, index) => index));
  assert.deepEqual(state.rows.map((row) => row.rowId), rows.map((row) => row.rowId));
});

test('Business: combinations without IP Mapping are listed as invalid and the rest still generate', async () => {
  const rules = makeSyntheticRules();
  delete rules.IPTV_4K.rules[0].site_outputs.HCM;
  const server = makeServer({ rules });
  const state = await runAutomaticBatch(buildCombinationRows(request({ ipType: 'NonDRM' })), server.deps);
  const outputs = options.getIpOutputValues('NonDRM');

  assert.deepEqual(summarizePlan(state), {
    expectedFiles: outputs.length * 2, validCombinations: outputs.length, invalidCombinations: outputs.length, warningCount: 0,
  });
  assert.ok(state.rows.filter((row) => row.input.site === 'HCM').every(
    (row) => row.status === 'failed' && row.issues[0].code === 'IP_MAPPING_MISSING' && row.failure.phase === 'validation' && !row.result,
  ));
  assert.ok(state.rows.filter((row) => row.input.site === 'HN').every((row) => row.status === 'success'));
  assert.ok(server.log.generate.flat().every((rowId) => rowId.startsWith('HN-')), 'invalid rows are never sent for generation');

  const zip = readZip(buildBatchZip(state, { groupBySite: true }));
  assert.ok(Object.keys(zip).every((name) => !name.startsWith('HCM/')));
  assert.equal(buildBatchSummaryCsv(state).split('\r\n').length, outputs.length * 2 + 1, 'invalid rows stay visible in the summary');
});

test('Business: one IP Output missing from the mapping is invalid only for the site that lacks it', async () => {
  const rules = makeSyntheticRules();
  delete rules.DRM.rules.find((rule) => rule.site === 'HN').valueMap['31'];
  const state = await runAutomaticBatch(buildCombinationRows(request({ ipOutputs: ['31', '32'] })), makeServer({ rules }).deps);

  assert.deepEqual(
    state.rows.map((row) => [row.rowId, row.status]),
    [['HN-31', 'failed'], ['HN-32', 'success'], ['HCM-31', 'success'], ['HCM-32', 'success']],
  );
  assert.equal(state.rows[0].issues[0].code, 'IP_OUTPUT_NOT_IN_VALUE_MAP');
});

test('Business: chunk failures keep other results, ZIP is partial, and retry regenerates only failed rows', async () => {
  let failSecondRequest = true;
  const server = makeServer({
    beforeGenerate: (_rows, requestNumber) => {
      if (requestNumber === 2 && failSecondRequest) throw new Error('network down');
    },
  });
  const rows = buildCombinationRows(request());
  const first = await runAutomaticBatch(rows, server.deps);
  const failedIds = server.log.generate[1];

  assert.equal(getBatchCounts(first).failed, failedIds.length);
  assert.equal(getBatchCounts(first).success, rows.length - failedIds.length);
  assert.ok(first.rows.filter((row) => failedIds.includes(row.rowId)).every((row) => row.failure.phase === 'generation' && !row.result));

  const partialZip = readZip(buildBatchZip(first, { groupBySite: true }));
  const jsonFiles = Object.keys(partialZip).filter((name) => name.endsWith('.json') && name.includes('/'));
  assert.equal(jsonFiles.length, rows.length - failedIds.length);
  assert.ok(buildBatchSummaryCsv(first).includes('GENERATION_FAILED'));

  failSecondRequest = false;
  const before = server.log.generate.length;
  const retried = await retryFailedRows(first, server.deps);
  assert.deepEqual(server.log.generate.slice(before).flat().sort(), [...failedIds].sort());
  assert.equal(getBatchCounts(retried).success, rows.length);
  assert.equal(getBatchCounts(retried).failed, 0);
  for (const row of retried.rows) {
    const wasFailed = failedIds.includes(row.rowId);
    assert.equal(row.attempts, wasFailed ? 2 : 1, `${row.rowId} must not be regenerated unless it failed`);
    if (!wasFailed) assert.equal(row.result.content, first.rows[row.index].result.content);
  }
  assert.equal(listDownloadableFiles(retried).length, rows.length);
});

test('Business: a single failing combination is isolated and retried after the cause is fixed', async () => {
  let healthy = false;
  const generate = (values) => {
    if (!healthy && values.site === 'HN' && values.ipOutput === '31') return Promise.reject(new Error('Failed to load template'));
    return generateJson(values);
  };
  const server = makeServer({ generate });
  const rows = buildCombinationRows(request({ ipOutputs: ['30', '31', '32'] }));
  const state = await runAutomaticBatch(rows, server.deps);

  assert.deepEqual(state.rows.filter((row) => row.status === 'failed').map((row) => row.rowId), ['HN-31']);
  assert.equal(getBatchCounts(state).success, 5);

  healthy = true;
  const before = server.log.generate.length;
  const retried = await retryFailedRows(state, server.deps);
  assert.deepEqual(server.log.generate.slice(before), [['HN-31']]);
  assert.equal(getBatchCounts(retried).success, 6);
  assert.equal(retried.rows[1].attempts, 2);
  assert.equal(retried.rows[0].attempts, 1);
});

test('Business: rows left Pending by the output budget are requested again until every file exists', async () => {
  const server = makeServer({ engineOptions: { maxOutputBytes: 1, concurrency: 1 } });
  const rows = buildCombinationRows(request({ ipOutputs: ['30', '31', '32'], targetSites: 'HN' }));
  const state = await generatePendingRows(await validateRows(rows, server.deps), server.deps);

  assert.equal(getBatchCounts(state).success, 3);
  assert.equal(server.log.generate.length, 3, 'one request per row because each response used the whole budget');
  assert.ok(state.rows.every((row) => row.attempts === 1));
});

test('Business: Configurator option values, order and file name rule stay centralised', async () => {
  assert.deepEqual(options.SITE_OPTIONS, [{ value: 'HN', label: 'HN' }, { value: 'HCM', label: 'HCM' }]);
  assert.deepEqual(options.IP_TYPE_OPTIONS, [{ value: 'DRM', label: 'DRM' }, { value: 'NonDRM', label: 'Non-DRM' }]);
  assert.deepEqual(options.LOGO_VALUES, ['Fplay_TT_EPL.png', 'Fplay_TTDQ.png', 'Fplay_TT.png']);
  assert.deepEqual(options.LOGO_POSITION_OPTIONS.map((option) => [option.value, option.label]), [
    ['top-right', 'Top Right'], ['bottom-right', 'Bottom Right'], ['top-left', 'Top Left'], ['bottom-left', 'Bottom Left'], ['epl', 'EPL'],
  ]);
  assert.equal(options.buildConfiguratorFilename({ template: 'EPL_4KA_2audio.json', site: 'HCM', ipOutput: '204' }), 'EPL_HCM_EPL_4KA_2audio_204.json');
  assert.equal(options.buildConfiguratorFilename({ template: 'HD_1audio.JSON', site: 'HN', ipOutput: '17' }), 'HN_HD_1audio_17.json');

  const form = await readFile(path.join(root, 'src', 'components', 'configurator-form.tsx'), 'utf8');
  assert.ok(form.includes("from '@/lib/configurator-options'"));
  assert.ok(form.includes('buildConfiguratorFilename(data)'));
  assert.doesNotMatch(form, /const (sites|ipTypes|ipOutputsNonDRM|ipOutputsDRM|logos|logoPositions) = \[/);
});

async function clientImportClosure(entryFile) {
  const seen = new Set();
  const pending = [path.join(root, entryFile)];
  while (pending.length > 0) {
    const file = pending.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const source = await readFile(file, 'utf8');
    if (/^\s*['"]use server['"]/.test(source)) continue; // Server Action boundary: never bundled into the client.
    for (const match of source.matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)) {
      const specifier = match[1];
      const base = specifier.startsWith('@/')
        ? path.join(root, 'src', specifier.slice(2))
        : specifier.startsWith('.')
          ? path.resolve(path.dirname(file), specifier)
          : undefined;
      if (!base) continue;
      const candidate = [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')].find(
        (item) => existsSync(item) && !item.endsWith(path.sep) && /\.(tsx?|json)$/.test(item),
      );
      if (candidate) pending.push(candidate);
    }
  }
  return [...seen].map((file) => path.relative(root, file).replaceAll('\\', '/'));
}

test('Business: IP Mapping never enters the client bundle of the Configurator or Batch pages', async () => {
  for (const entry of ['src/components/batch-configuration.tsx', 'src/components/configurator-form.tsx']) {
    const closure = await clientImportClosure(entry);
    assert.ok(closure.length > 5, `${entry} closure was not resolved`);
    assert.deepEqual(closure.filter((file) => file.includes('ip-mapping-rules')), [], entry);
    assert.deepEqual(closure.filter((file) => file === 'src/lib/server-template.ts'), [], entry);
  }
});

test('Business: Batch Configuration is a routed, visible module and no longer Coming Soon', () => {
  const visible = navigation.navigationSections.flatMap((section) => section.items);
  const item = visible.find((candidate) => candidate.label === 'Batch Configuration');
  assert.equal(item.href, '/batch');
  assert.equal(item.kind, 'route');
  assert.equal(navigation.moduleVisibility.batchConfiguration, true);
  assert.ok(navigation.dashboardModules.some((module) => module.label === 'Batch Configuration'));
  assert.ok(!navigation.comingSoonModules.some((module) => module.label === 'Batch Configuration'));
  assert.ok(existsSync(path.join(root, 'src', 'app', 'batch', 'page.tsx')));
  assert.ok(visible.some((candidate) => candidate.label === 'Debug Package Analyzer' && candidate.kind === 'planned'));
});

test('Live template: EPL_4KA_2audio keeps both Jobs and matches single generation for every combination', async () => {
  const index = JSON.parse(await readFile(path.join(root, 'public', 'templates', 'index.json'), 'utf8'));
  const entry = index.entries.find((candidate) => candidate.filename === TEMPLATE);
  assert.ok(entry?.enabled && entry.configuratorCompatible, `${TEMPLATE} must be an available catalog template`);
  const live = JSON.parse(await readFile(path.join(root, 'public', 'templates', TEMPLATE), 'utf8'));

  for (const ipType of ['DRM', 'NonDRM']) {
    const rows = buildCombinationRows(request({ ipType }));
    const engineDeps = { catalog: index, ipMappingRules: syntheticRules, generate: generateJson };
    const deps = {
      validate: async (chunk) => ({ ok: true, state: createBatchState(chunk, engineDeps) }),
      generate: async (chunk) => ({
        ok: true,
        state: await withFixtures({ [TEMPLATE]: live }, () => runBatch(chunk, engineDeps, { maxRows: BATCH_LIMITS.maxRowsPerRequest })),
      }),
    };
    const state = await runAutomaticBatch(rows, deps);
    assert.equal(getBatchCounts(state).success, rows.length, ipType);
    for (const row of state.rows) {
      assert.equal(row.result.jobCount, entry.jobCount);
      assert.deepEqual(row.result.codecs, entry.detectedCodecs);
      assert.equal(row.result.content, await withFixtures({ [TEMPLATE]: live }, () => generateJson({ ...row.input })));
    }
    assert.equal(Object.keys(readZip(buildBatchZip(state, { groupBySite: true }))).length, rows.length + 2);
  }
});

test('Live template: every catalog template has IP Mapping for every IP Output on both sites', async () => {
  const index = JSON.parse(await readFile(path.join(root, 'public', 'templates', 'index.json'), 'utf8'));
  const realRules = require('../../src/lib/ip-mapping-rules.json');
  const templates = index.entries.filter((entry) => entry.enabled && entry.validationStatus === 'valid' && entry.configuratorCompatible);
  assert.ok(templates.length > 0);

  for (const entry of templates) {
    for (const ipType of ['DRM', 'NonDRM']) {
      const rows = buildCombinationRows(request({ template: entry.filename, ipType }));
      const state = createBatchState(rows, { catalog: index, ipMappingRules: realRules });
      const invalid = state.rows.filter((row) => row.issues.some((issue) => issue.severity === 'error'));
      assert.deepEqual(
        invalid.map((row) => `${row.rowId}: ${row.issues[0].code}`),
        [],
        `${entry.filename} ${ipType}`,
      );
    }
  }
});
