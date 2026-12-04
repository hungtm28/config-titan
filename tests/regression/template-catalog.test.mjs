import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { synchronizeTemplateCatalog } from '../../scripts/template-catalog.mjs';

async function createWorkspace() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'headend-template-catalog-'));
  const templatesDirectory = path.join(root, 'public', 'templates');
  const configDirectory = path.join(root, 'config');
  await mkdir(templatesDirectory, { recursive: true });
  await mkdir(configDirectory, { recursive: true });
  return {
    root,
    templatesDirectory,
    settingsPath: path.join(configDirectory, 'template-catalog.settings.json'),
    statePath: path.join(configDirectory, 'template-catalog.state.json'),
    indexPath: path.join(templatesDirectory, 'index.json'),
  };
}

async function withWorkspace(run) {
  const workspace = await createWorkspace();
  try {
    await run(workspace);
  } finally {
    await rm(workspace.root, { recursive: true, force: true });
  }
}

function makeJob(name, codec) {
  return {
    Name: name,
    Device: { Template: { Name: `${name}_${codec}` } },
  };
}

function templateContent(...jobs) {
  return `${JSON.stringify(jobs, null, 2)}\n`;
}

async function writeSettings(workspace, settings) {
  await writeFile(workspace.settingsPath, `${JSON.stringify(settings, null, 2)}\n`, 'utf8');
}

async function sync(workspace) {
  return synchronizeTemplateCatalog(workspace);
}

test('Business: migrates the existing filename list and display order without changing template files', async () => {
  await withWorkspace(async (workspace) => {
    const first = templateContent(makeJob('FirstJob', 'H264'));
    const second = templateContent(makeJob('SecondJob', 'H265'));
    await writeFile(path.join(workspace.templatesDirectory, 'first.json'), first);
    await writeFile(path.join(workspace.templatesDirectory, 'second.json'), second);
    await writeFile(
      workspace.indexPath,
      `${JSON.stringify({ templates: ['second.json', 'first.json'] }, null, 2)}\n`,
    );
    await writeFile(path.join(workspace.templatesDirectory, 'index.metadata.json'), '{"ignored":true}');
    await writeFile(path.join(workspace.templatesDirectory, 'catalog.local.json'), '{"ignored":true}');

    const result = await sync(workspace);
    assert.deepEqual(result.index.templates, ['second.json', 'first.json']);
    assert.deepEqual(result.index.configuratorTemplates, ['second.json', 'first.json']);
    assert.equal(result.index.entries.length, 2);
    assert.deepEqual(result.index.entries[0].detectedCodecs, ['H265']);
    assert.equal(result.index.entries[0].jobCount, 1);
    assert.equal(result.index.entries[0].displayOrder, 0);
    assert.equal(result.report.initialized, true);
    assert.equal(result.report.invalid.length, 0);
    assert.equal(await readFile(path.join(workspace.templatesDirectory, 'first.json'), 'utf8'), first);
    assert.equal(await readFile(path.join(workspace.templatesDirectory, 'second.json'), 'utf8'), second);

    const secondSync = await sync(workspace);
    assert.deepEqual(secondSync.report.changed, []);
    assert.deepEqual(secondSync.report.added, []);
    assert.equal(secondSync.index.entries[0].templateRevision, 1);
  });
});

test('Business: reports additions, overwrites and deletions while preserving manual settings', async () => {
  await withWorkspace(async (workspace) => {
    const original = templateContent(makeJob('OriginalJob', 'H264'));
    await writeFile(path.join(workspace.templatesDirectory, 'curated.json'), original);
    await writeFile(path.join(workspace.templatesDirectory, 'removed.json'), original);
    await writeSettings(workspace, {
      version: 1,
      autoEnableNewTemplates: false,
      templates: {
        'curated.json': {
          enabled: true,
          displayName: 'Owner curated name',
          displayOrder: 7,
        },
        'removed.json': {
          enabled: true,
          displayName: 'Removed entry',
          displayOrder: 8,
        },
      },
    });
    await sync(workspace);

    const overwritten = templateContent(makeJob('UpdatedJob', 'H265'));
    const added = templateContent(makeJob('NewJob', 'H264'), makeJob('NewJob2', 'H265'));
    const manualSettings = await readFile(workspace.settingsPath, 'utf8');
    await writeFile(path.join(workspace.templatesDirectory, 'curated.json'), overwritten);
    await writeFile(path.join(workspace.templatesDirectory, 'new.json'), added);
    await rm(path.join(workspace.templatesDirectory, 'removed.json'));

    const result = await sync(workspace);
    assert.deepEqual(result.report.added, ['new.json']);
    assert.deepEqual(result.report.changed, ['curated.json']);
    assert.deepEqual(result.report.deleted, ['removed.json']);
    assert.equal(result.index.entries.length, 2);

    const curated = result.index.entries.find((entry) => entry.filename === 'curated.json');
    const newlyAdded = result.index.entries.find((entry) => entry.filename === 'new.json');
    assert.equal(curated.displayName, 'Owner curated name');
    assert.equal(curated.displayOrder, 7);
    assert.equal(curated.templateRevision, 2);
    assert.equal(newlyAdded.enabled, false);
    assert.equal(newlyAdded.jobCount, 2);
    assert.deepEqual(newlyAdded.detectedCodecs, ['H264', 'H265']);
    assert.deepEqual(result.index.templates, ['curated.json']);
    assert.equal(await readFile(path.join(workspace.templatesDirectory, 'curated.json'), 'utf8'), overwritten);
    assert.equal(await readFile(path.join(workspace.templatesDirectory, 'new.json'), 'utf8'), added);
    assert.equal(await readFile(workspace.settingsPath, 'utf8'), manualSettings);
  });
});

test('Business: recognizes a content-preserving rename and removes the old filename from the catalog', async () => {
  await withWorkspace(async (workspace) => {
    const original = templateContent(makeJob('RenamedJob', 'H264'));
    await writeFile(path.join(workspace.templatesDirectory, 'before.json'), original);
    await writeSettings(workspace, {
      version: 1,
      autoEnableNewTemplates: false,
      templates: {
        'before.json': { enabled: true, displayName: 'Old name', displayOrder: 3 },
      },
    });
    await sync(workspace);
    await rename(
      path.join(workspace.templatesDirectory, 'before.json'),
      path.join(workspace.templatesDirectory, 'after.json'),
    );

    const result = await sync(workspace);
    assert.deepEqual(result.report.renamed, [{ from: 'before.json', to: 'after.json' }]);
    assert.deepEqual(result.report.deleted, []);
    assert.deepEqual(result.index.templates, []);
    assert.deepEqual(result.index.entries.map((entry) => entry.filename), ['after.json']);
    assert.equal(result.index.entries[0].templateRevision, 1);
  });
});

test('Business: keeps invalid JSON visible in the library but excludes it from selectable catalog lists', async () => {
  await withWorkspace(async (workspace) => {
    await writeFile(
      path.join(workspace.templatesDirectory, 'broken.json'),
      '{"configuration":"must not be echoed"',
    );
    await writeFile(
      path.join(workspace.templatesDirectory, 'unsupported.json'),
      JSON.stringify([null, 1, 'not a Job']),
    );
    await writeSettings(workspace, {
      version: 1,
      autoEnableNewTemplates: true,
      templates: {},
    });

    const result = await sync(workspace);
    assert.equal(result.index.entries.length, 2);
    assert.deepEqual(result.index.templates, []);
    assert.deepEqual(result.index.configuratorTemplates, []);
    assert.equal(result.report.invalid.length, 2);
    assert.equal(
      result.summary.includes('must not be echoed'),
      false,
    );
  });
});

test('Business: auto-enable policy includes newly discovered valid templates when the owner enables that policy', async () => {
  await withWorkspace(async (workspace) => {
    await writeFile(
      path.join(workspace.templatesDirectory, 'new-job.json'),
      templateContent(makeJob('NewJob', 'H264')),
    );
    await writeSettings(workspace, {
      version: 1,
      autoEnableNewTemplates: true,
      templates: {},
    });

    const result = await sync(workspace);
    assert.deepEqual(result.index.templates, ['new-job.json']);
    assert.deepEqual(result.index.configuratorTemplates, ['new-job.json']);
    assert.equal(result.index.entries[0].enabled, true);
  });
});
