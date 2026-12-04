import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const METADATA_FILE_NAMES = new Set([
  'index.json',
  'catalog.json',
  'metadata.json',
  'meta.json',
  'schema.json',
]);

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toPosixPath(value) {
  return value.split(path.sep).join('/');
}

function isMetadataFile(filename) {
  const basename = path.posix.basename(filename).toLowerCase();
  return (
    METADATA_FILE_NAMES.has(basename) ||
    /\.(?:meta|metadata|schema)\.json$/i.test(basename) ||
    /^catalog[._-].*\.json$/i.test(basename)
  );
}

async function walkJsonFiles(directory, relativeDirectory = '') {
  const files = [];
  const entries = await readdir(directory, { withFileTypes: true });

  for (const entry of entries) {
    const relativePath = relativeDirectory
      ? path.join(relativeDirectory, entry.name)
      : entry.name;
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await walkJsonFiles(absolutePath, relativePath));
    } else if (
      entry.isFile() &&
      path.extname(entry.name).toLowerCase() === '.json' &&
      !isMetadataFile(toPosixPath(relativePath))
    ) {
      files.push(toPosixPath(relativePath));
    }
  }

  return files;
}

function collectCodecs(document) {
  const codecs = new Set();
  const pending = [document];

  while (pending.length > 0) {
    const value = pending.pop();
    if (typeof value === 'string') {
      const upper = value.toUpperCase();
      if (/(^|[^A-Z0-9])(?:H[._ -]?264|AVC)(?=$|[^A-Z0-9])/.test(upper)) codecs.add('H264');
      if (/(^|[^A-Z0-9])(?:H[._ -]?265|HEVC)(?=$|[^A-Z0-9])/.test(upper)) codecs.add('H265');
    } else if (Array.isArray(value)) {
      pending.push(...value);
    } else if (isRecord(value)) {
      pending.push(...Object.values(value));
    }
  }

  return ['H264', 'H265'].filter((codec) => codecs.has(codec));
}

function inspectTemplate(content) {
  let document;
  try {
    document = JSON.parse(content.toString('utf8'));
  } catch {
    return {
      jobCount: 0,
      detectedCodecs: [],
      validationStatus: 'invalid',
      validationMessage: 'Invalid JSON syntax.',
      configuratorCompatible: false,
    };
  }

  const isRootArray = Array.isArray(document);
  const jobs = isRootArray ? document : isRecord(document) ? [document] : [];
  const isTitanJob = (job) =>
    isRecord(job) &&
    isRecord(job.Device) &&
    isRecord(job.Device.Template) &&
    (typeof job.Name === 'string' || typeof job.Device.Template.Name === 'string');
  const supported = jobs.length > 0 && jobs.every(isTitanJob);
  const configuratorCompatible =
    isRootArray &&
    supported &&
    jobs.every((job) =>
      typeof job.Name === 'string' &&
      typeof job.Device.Template.Name === 'string',
    );

  return {
    jobCount: jobs.length,
    detectedCodecs: collectCodecs(document),
    validationStatus: supported ? 'valid' : 'invalid',
    validationMessage: supported ? undefined : 'Unsupported TITAN Job structure.',
    configuratorCompatible,
  };
}

function getDefaultDisplayName(filename) {
  return path.posix.basename(filename).replace(/\.json$/i, '');
}

async function readJsonIfPresent(filename) {
  try {
    return JSON.parse(await readFile(filename, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

function validateSettings(settings) {
  if (
    !isRecord(settings) ||
    settings.version !== 1 ||
    typeof settings.autoEnableNewTemplates !== 'boolean' ||
    !isRecord(settings.templates)
  ) {
    throw new Error('Template catalog settings must use version 1 with a templates object.');
  }

  for (const [filename, value] of Object.entries(settings.templates)) {
    if (
      !filename ||
      !isRecord(value) ||
      typeof value.enabled !== 'boolean' ||
      typeof value.displayName !== 'string' ||
      !value.displayName.trim() ||
      typeof value.displayOrder !== 'number' ||
      !Number.isFinite(value.displayOrder)
    ) {
      throw new Error(`Invalid manual catalog settings for "${filename}".`);
    }
  }

  return settings;
}

function validateState(state) {
  if (!isRecord(state) || state.version !== 1 || !isRecord(state.files)) {
    throw new Error('Template catalog sync state is invalid.');
  }
  for (const [filename, value] of Object.entries(state.files)) {
    if (
      !filename ||
      !isRecord(value) ||
      typeof value.contentHash !== 'string' ||
      typeof value.revision !== 'number' ||
      !Number.isInteger(value.revision) ||
      value.revision < 1 ||
      typeof value.present !== 'boolean'
    ) {
      throw new Error(`Invalid sync state for "${filename}".`);
    }
  }
  return state;
}

async function migrateSettings(settingsPath, indexPath) {
  const legacyIndex = await readJsonIfPresent(indexPath);
  const legacyNames =
    isRecord(legacyIndex) && Array.isArray(legacyIndex.templates)
      ? legacyIndex.templates.filter((name) => typeof name === 'string')
      : [];
  const templates = {};
  legacyNames.forEach((filename, displayOrder) => {
    templates[filename] = {
      enabled: true,
      displayName: getDefaultDisplayName(filename),
      displayOrder,
    };
  });
  const settings = {
    version: 1,
    autoEnableNewTemplates: false,
    templates,
  };
  await mkdir(path.dirname(settingsPath), { recursive: true });
  await writeFile(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, 'utf8');
  return settings;
}

async function findTemplateFiles(templatesDirectory) {
  const filenames = (await walkJsonFiles(templatesDirectory)).sort(compareNames);
  const foldedNames = new Map();
  for (const filename of filenames) {
    const folded = filename.toLowerCase();
    const group = foldedNames.get(folded) ?? [];
    group.push(filename);
    foldedNames.set(folded, group);
  }

  const files = [];
  for (const filename of filenames) {
    const content = await readFile(path.join(templatesDirectory, ...filename.split('/')));
    const inspection = inspectTemplate(content);
    const caseCollision = (foldedNames.get(filename.toLowerCase()) ?? []).length > 1;
    files.push({
      filename,
      contentHash: createHash('sha256').update(content).digest('hex'),
      fileSize: content.byteLength,
      ...inspection,
      ...(caseCollision
        ? {
            validationStatus: 'invalid',
            validationMessage: 'Filename casing conflicts with another JSON file.',
            configuratorCompatible: false,
          }
        : {}),
    });
  }
  return files;
}

function findRenames(newFiles, missingFiles, previousFiles, currentFiles) {
  const matches = new Map();
  const usedOld = new Set();
  const usedNew = new Set();
  const currentHashes = new Map(currentFiles.map((file) => [file.filename, file.contentHash]));

  function matchUnique(oldCandidates, newCandidates, matchesPredicate) {
    for (const oldName of oldCandidates) {
      if (usedOld.has(oldName)) continue;
      const candidates = newCandidates.filter(
        (newName) => !usedNew.has(newName) && matchesPredicate(oldName, newName),
      );
      if (candidates.length !== 1) continue;
      const newName = candidates[0];
      const reverseCandidates = oldCandidates.filter(
        (candidate) =>
          !usedOld.has(candidate) &&
          matchesPredicate(candidate, newName),
      );
      if (reverseCandidates.length !== 1) continue;
      matches.set(newName, oldName);
      usedOld.add(oldName);
      usedNew.add(newName);
    }
  }

  matchUnique(
    missingFiles,
    newFiles,
    (oldName, newName) => oldName.toLowerCase() === newName.toLowerCase(),
  );
  matchUnique(
    missingFiles,
    newFiles,
    (oldName, newName) => previousFiles[oldName]?.contentHash === currentHashes.get(newName),
  );

  return matches;
}

function compareNames(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function formatReport(report, entries) {
  const lines = ['Template catalog synchronization complete.'];
  if (report.initialized) {
    lines.push(`Initialized sync history for ${entries.length} discovered template file(s).`);
  } else {
    lines.push(`New: ${report.added.length}; changed: ${report.changed.length}; renamed: ${report.renamed.length}; deleted: ${report.deleted.length}.`);
  }
  if (report.added.length) lines.push(`New files: ${report.added.join(', ')}`);
  if (report.changed.length) lines.push(`Changed files: ${report.changed.join(', ')}`);
  if (report.renamed.length) {
    lines.push(`Renamed files: ${report.renamed.map(({ from, to }) => `${from} -> ${to}`).join(', ')}`);
  }
  if (report.deleted.length) lines.push(`Deleted files: ${report.deleted.join(', ')}`);
  if (report.invalid.length) {
    lines.push(`Invalid files: ${report.invalid.map(({ filename, message }) => `${filename} (${message})`).join(', ')}`);
  } else {
    lines.push('Invalid files: none.');
  }
  lines.push(`Available: ${report.availableCount}; Configurator-ready: ${report.configuratorCount}.`);
  return lines.join('\n');
}

export async function synchronizeTemplateCatalog({
  templatesDirectory,
  settingsPath,
  statePath,
  indexPath,
}) {
  const existingSettings = await readJsonIfPresent(settingsPath);
  const settings = existingSettings === null
    ? await migrateSettings(settingsPath, indexPath)
    : validateSettings(existingSettings);
  const previousStateRaw = await readJsonIfPresent(statePath);
  const initialized = previousStateRaw === null;
  const previousState = previousStateRaw
    ? validateState(previousStateRaw)
    : { version: 1, files: {} };

  const files = await findTemplateFiles(templatesDirectory);
  const currentNames = new Set(files.map((file) => file.filename));
  const missingFiles = Object.entries(previousState.files)
    .filter(([filename, state]) => state.present && !currentNames.has(filename))
    .map(([filename]) => filename);
  const newFiles = files
    .filter((file) => !previousState.files[file.filename]?.present)
    .map((file) => file.filename);
  const renamedFrom = findRenames(newFiles, missingFiles, previousState.files, files);
  const renamedSources = new Set(renamedFrom.values());
  const renamedTargets = new Set(renamedFrom.keys());
  const added = initialized ? [] : newFiles.filter((filename) => !renamedTargets.has(filename));
  const deleted = initialized ? [] : missingFiles.filter((filename) => !renamedSources.has(filename));
  const renamed = initialized
    ? []
    : [...renamedFrom].map(([to, from]) => ({ from, to }));

  const previousFileForCurrent = new Map();
  for (const file of files) {
    const previous = previousState.files[file.filename];
    if (previous) previousFileForCurrent.set(file.filename, previous);
    else {
      const renamedSource = renamedFrom.get(file.filename);
      if (renamedSource) previousFileForCurrent.set(file.filename, previousState.files[renamedSource]);
    }
  }

  const changed = [];
  const nextStateFiles = Object.fromEntries(
    Object.entries(previousState.files).map(([filename, state]) => [
      filename,
      { ...state, present: currentNames.has(filename) },
    ]),
  );
  let nextDisplayOrder = Math.max(
    -1,
    ...Object.values(settings.templates).map((value) => value.displayOrder),
  ) + 1;
  const entries = files.map((file) => {
    const previous = previousFileForCurrent.get(file.filename);
    const contentChanged = Boolean(previous && previous.contentHash !== file.contentHash);
    if (!initialized && contentChanged) changed.push(file.filename);
    const revision = previous
      ? previous.revision + (contentChanged ? 1 : 0)
      : 1;
    nextStateFiles[file.filename] = {
      contentHash: file.contentHash,
      revision,
      present: true,
    };

    const manual = settings.templates[file.filename];
    const entry = {
      filename: file.filename,
      displayName: manual?.displayName ?? getDefaultDisplayName(file.filename),
      enabled: manual?.enabled ?? settings.autoEnableNewTemplates,
      displayOrder: manual?.displayOrder ?? nextDisplayOrder++,
      fileSize: file.fileSize,
      contentHash: file.contentHash,
      jobCount: file.jobCount,
      detectedCodecs: file.detectedCodecs,
      validationStatus: file.validationStatus,
      ...(file.validationMessage ? { validationMessage: file.validationMessage } : {}),
      configuratorCompatible: file.configuratorCompatible,
      templateRevision: revision,
    };
    if (manual) nextDisplayOrder = Math.max(nextDisplayOrder, manual.displayOrder + 1);
    return entry;
  });
  const orderedEntries = entries.sort(
    (left, right) =>
      left.displayOrder - right.displayOrder || compareNames(left.filename, right.filename),
  );
  const templates = orderedEntries
    .filter((entry) => entry.enabled && entry.validationStatus === 'valid')
    .map((entry) => entry.filename);
  const configuratorTemplates = orderedEntries
    .filter(
      (entry) =>
        entry.enabled &&
        entry.validationStatus === 'valid' &&
        entry.configuratorCompatible,
    )
    .map((entry) => entry.filename);
  const index = { templates, entries: orderedEntries, configuratorTemplates };
  const state = { version: 1, files: nextStateFiles };

  await mkdir(path.dirname(statePath), { recursive: true });
  await mkdir(path.dirname(indexPath), { recursive: true });
  const serializedState = `${JSON.stringify(state, null, 2)}\n`;
  const serializedIndex = `${JSON.stringify(index, null, 2)}\n`;
  if (JSON.stringify(previousStateRaw) !== JSON.stringify(state)) {
    await writeFile(statePath, serializedState, 'utf8');
  }
  const currentIndex = await readJsonIfPresent(indexPath);
  if (JSON.stringify(currentIndex) !== JSON.stringify(index)) {
    await writeFile(indexPath, serializedIndex, 'utf8');
  }

  const report = {
    initialized,
    added,
    changed,
    renamed,
    deleted,
    invalid: orderedEntries
      .filter((entry) => entry.validationStatus === 'invalid')
      .map((entry) => ({
        filename: entry.filename,
        message: entry.validationMessage ?? 'Unsupported template structure.',
      })),
    availableCount: templates.length,
    configuratorCount: configuratorTemplates.length,
  };

  return { index, state, report, summary: formatReport(report, orderedEntries) };
}
