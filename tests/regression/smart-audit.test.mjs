import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { extractStandardProfileJobs } = require('../../src/lib/standard-profiles/extractor.ts');
const { runSmartAudit } = require('../../src/lib/smart-audit/engine.ts');
const { parseJsonDocument } = require('../../src/lib/comparison/json-utils.ts');
const {
  exportAuditReportCsv,
  exportAuditReportJson,
  exportFullProfileCsv,
  exportLegacyAuditCsv,
  exportMismatchCsv,
} = require('../../src/lib/smart-audit/export.ts');

function makeVideoVariant(variantPid, bitrate = 1000, codec = 'H264') {
  return {
    VariantPid: variantPid,
    Encoding: {
      Codec: codec,
      Bitrate: bitrate,
      Mode: 'CBR',
      FrameType: 'Progressive',
      GopParameters: { GopSize: 50 },
    },
    FrameRateParameters: { FrameRate: 25, Numerator: 25, Denominator: 1 },
    FrameSizeParameters: { Resolution: 'HD', Width: 1920, Height: 1080 },
    BFrameConfiguration: { Min: 0, Max: 2, EnableHierarchical: true },
    VideoQuality: { PremiumVideoQuality: 'Standard' },
    LogoInsertions: [],
  };
}

function makeVideoTrack(pid, streamIdentifier, variants) {
  return {
    Pid: pid,
    StreamIdentifier: streamIdentifier,
    BitrateMode: 'CBR',
    LogoInsertions: [{ Enable: false, FileName: 'private-logo-name.png' }],
    Variants: variants,
  };
}

function makeAudioTrack(pid, language, codec, bitrate) {
  return {
    Pid: pid,
    StreamIdentifier: `audio-${pid}`,
    Language: language,
    Encoding: { Codec: codec },
    Variants: [{ AACParameters: { BitRate: bitrate } }],
  };
}

function makeProfile(programNumber, videoMappings, audioMappings, tsBitrate = 10000000) {
  return {
    ProgramNumber: programNumber,
    TSBitrate: tsBitrate,
    Disabled: false,
    TracksMapping: {
      VideoTrackList: videoMappings,
      AudioTrackList: audioMappings,
    },
  };
}

function makeJob(name, options = {}) {
  const {
    templateName = `${name} Template`,
    firstBitrate = 1000,
    secondBitrate = 2000,
    trackPids = [101, 102],
    streamIdentifiers = ['video-a', 'video-b'],
    identicalTracks = false,
    videoMappings = [{ TrackIdx: 0, VariantIdx: 0 }, { TrackIdx: 1, VariantIdx: 0 }],
    profileNumber = 1,
  } = options;
  return {
    Name: name,
    UID: 'private-job-id',
    Input: [{ Url: 'private-input-url' }],
    Outputs: [{ Url: 'private-output-url', Credential: 'private-output-secret' }],
    Device: {
      Template: {
        Name: templateName,
        Tracks: {
          VideoTracks: [
            makeVideoTrack(trackPids[0], streamIdentifiers[0], [
              makeVideoVariant(11, firstBitrate),
              makeVideoVariant(12, firstBitrate + 500),
            ]),
            makeVideoTrack(trackPids[1], streamIdentifiers[1], identicalTracks
              ? [makeVideoVariant(11, firstBitrate), makeVideoVariant(12, firstBitrate + 500)]
              : [makeVideoVariant(21, secondBitrate, 'H265')]),
          ],
          AudioTracks: [
            makeAudioTrack(201, 'eng', 'AAC', 128000),
            makeAudioTrack(202, 'fra', 'MPEG-L2', 192000),
          ],
        },
        FormatConfigurations: [
          {
            Type: 'Multi TS',
            TSMuxer: {
              Profiles: [
                makeProfile(profileNumber, videoMappings, [
                  { TrackIdx: 0, VariantIdx: 0 },
                  { TrackIdx: 1, VariantIdx: 0 },
                ]),
                makeProfile(profileNumber + 1, videoMappings.slice(0, 1), [
                  { TrackIdx: 0, VariantIdx: 0 },
                ], 12000000),
              ],
            },
          },
          {
            Type: 'HLS',
            TSMuxer: {
              Profiles: [makeProfile(profileNumber + 2, videoMappings.slice(0, 1), [])],
            },
          },
        ],
      },
    },
  };
}

function defaultCategories(overrides = {}) {
  return { video: true, audio: true, output: true, other: true, ...overrides };
}

function audit(actual, reference, overrides = {}) {
  return runSmartAudit({
    mode: 'current-template',
    actualJobs: actual,
    referenceJobs: reference,
    reference: {
      label: 'Synthetic reference',
      filename: 'synthetic.json',
      contentHash: 'hash-2',
      templateRevision: 2,
    },
    categories: defaultCategories(overrides),
  });
}

test('Business: Inspect Profiles includes every Job, Track, Variant, Format Configuration and Muxer Profile', () => {
  const jobs = extractStandardProfileJobs([
    makeJob('Primary', { firstBitrate: 1000 }),
    makeJob('Secondary', { firstBitrate: 3000 }),
  ]);
  const result = runSmartAudit({
    mode: 'inspect',
    actualJobs: jobs,
    reference: null,
    categories: defaultCategories(),
  });

  assert.equal(jobs.length, 2);
  assert.equal(jobs[1].videoTracks.length, 2);
  assert.equal(jobs[0].videoTracks[0].variants.length, 2);
  assert.equal(jobs[0].audioTracks.length, 2);
  assert.equal(jobs[0].formatConfigurations?.length, 2);
  assert.equal(jobs[0].profiles.length, 3);
  assert.ok(result.rows.some((row) => row.jobName === 'Secondary' && row.parameter === 'bitrate' && row.actual.value === 3000));
  assert.ok(result.rows.some((row) => row.track === 'Video Track 2 (PID 102)' && row.parameter === 'bitrate' && row.actual.value === 2000));
  assert.ok(result.rows.some((row) => row.profile === 'HLS / Muxer Profile 1'));
  assert.ok(result.rows.some((row) => row.parameter === 'audioTrackCount' && row.actual.value === 2));
  assert.equal(result.coverage.jobs.percentage, 100);
});

test('Business: Inspect one root-object Job keeps the full profile hierarchy', () => {
  const jobs = extractStandardProfileJobs(makeJob('Single Job'));
  const report = runSmartAudit({
    mode: 'inspect',
    actualJobs: jobs,
    reference: null,
    categories: defaultCategories(),
  });

  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].videoTracks.length, 2);
  assert.equal(jobs[0].audioTracks.length, 2);
  assert.equal(jobs[0].profiles.length, 3);
  assert.equal(report.coverage.jobs.percentage, 100);
  assert.ok(report.rows.some((row) => row.track === 'Video Track 2 (PID 102)'));
  assert.ok(report.rows.some((row) => row.track === 'Audio Track 2 (PID 202)'));
});

test('Business: invalid JSON is rejected by the shared bounded parser', () => {
  assert.throws(
    () => parseJsonDocument('{"Name":'),
    (error) => error?.code === 'invalid-json',
  );
});

test('Business: Current Template audit pairs reordered Jobs and detects a change isolated to Job and Track two', () => {
  const referenceJson = [
    makeJob('Service A', { firstBitrate: 1000 }),
    makeJob('Service B', { firstBitrate: 3000, secondBitrate: 4000 }),
  ];
  const actualJson = [
    makeJob('Service B', { firstBitrate: 3000, secondBitrate: 4100 }),
    makeJob('Service A', { firstBitrate: 1000 }),
  ];
  const report = audit(extractStandardProfileJobs(actualJson), extractStandardProfileJobs(referenceJson));

  assert.equal(report.coverage.jobs.percentage, 100);
  assert.ok(report.rows.some((row) =>
    row.jobName === 'Service B' &&
    row.track === 'Video Track 2 (PID 102)' &&
    row.parameter === 'bitrate' &&
    row.status === 'MISMATCH'));
  assert.ok(report.rows.some((row) => row.parameter === 'videoTrackCount' && row.status === 'PASS'));
});

test('Business: compares every Variant and mapping after the first without matching by array index', () => {
  const referenceJson = makeJob('Single', { firstBitrate: 1000 });
  const actualJson = makeJob('Single', {
    firstBitrate: 1000,
    videoMappings: [
      { TrackIdx: 0, VariantIdx: 0 },
      { TrackIdx: 0, VariantIdx: 1 },
    ],
  });
  const report = audit(
    extractStandardProfileJobs(actualJson),
    extractStandardProfileJobs(referenceJson),
  );
  assert.ok(report.rows.some((row) =>
    row.track === 'Video Track 1 (PID 101)' &&
    row.variant === 'Variant 2 (PID 12)' &&
    row.parameter === 'bitrate'));
  assert.ok(report.rows.some((row) => row.entityType === 'track-mapping' && row.status === 'MISMATCH' || row.status === 'AMBIGUOUS' || row.status === 'MISSING'));
  assert.ok(report.summary.PASS < report.rows.length);
});

test('Business: unresolved duplicate Track identities remain Ambiguous until manually mapped', () => {
  const duplicateTrackJob = makeJob('Duplicate Tracks', {
    trackPids: [100, 100],
    streamIdentifiers: ['same', 'same'],
    identicalTracks: true,
  });
  const source = extractStandardProfileJobs(duplicateTrackJob);
  const reference = extractStandardProfileJobs(duplicateTrackJob);
  const automatic = audit(source, reference);
  assert.ok(automatic.rows.some((row) => row.entityType === 'video-track' && row.status === 'AMBIGUOUS'));

  const manual = audit(source, reference, {});
  const manuallyMapped = runSmartAudit({
    mode: 'current-template',
    actualJobs: source,
    referenceJobs: reference,
    reference: { label: 'Synthetic', contentHash: 'hash-2', templateRevision: 2 },
    categories: defaultCategories(),
    manualMappings: [
      {
        entityType: 'video-track',
        sourceJobIndex: 0,
        referenceJobIndex: 0,
        sourceEntityId: 'job-0/video-track-0',
        referenceEntityId: 'job-0/video-track-0',
      },
      {
        entityType: 'video-track',
        sourceJobIndex: 0,
        referenceJobIndex: 0,
        sourceEntityId: 'job-0/video-track-1',
        referenceEntityId: 'job-0/video-track-1',
      },
    ],
  });
  assert.ok(manuallyMapped.rows.some((row) => row.parameter === 'bitrate' && row.status === 'PASS'));
  assert.equal(manual.summary.AMBIGUOUS > 0, true);
});

test('Business: unique compatible Job structure matches renamed Jobs without name identity', () => {
  const source = extractStandardProfileJobs(makeJob('Renamed actual', { templateName: 'Actual' }));
  const reference = extractStandardProfileJobs(makeJob('Renamed reference', { templateName: 'Reference' }));
  const automatic = audit(source, reference);
  assert.equal(automatic.coverage.jobs.percentage, 100);
  assert.ok(automatic.rows.some((row) =>
    row.jobName === 'Renamed actual' &&
    row.referenceJobName === 'Renamed reference' &&
    row.entityType === 'job'));
  const manual = runSmartAudit({
    mode: 'saved-standard',
    actualJobs: source,
    referenceJobs: reference,
    reference: { label: 'Saved', contentHash: 'old-hash', templateRevision: 1, driftStatus: 'Source Updated' },
    categories: defaultCategories(),
    manualMappings: [{
      entityType: 'job',
      sourceJobIndex: 0,
      referenceJobIndex: 0,
      sourceEntityId: 'job-0',
      referenceEntityId: 'job-0',
    }],
  });
  assert.equal(manual.coverage.jobs.percentage, 100);
  assert.equal(manual.reference.driftStatus, 'Source Updated');
  assert.ok(manual.rows.some((row) =>
    row.jobName === 'Renamed actual' &&
    row.referenceJobName === 'Renamed reference' &&
    row.parameter === 'bitrate'));
});

test('Business: Missing and Unknown remain incomplete and never become PASS', () => {
  const referenceJson = makeJob('Missing field');
  const actualJson = makeJob('Missing field');
  delete actualJson.Device.Template.Tracks.VideoTracks[0].Variants[0].Encoding.Bitrate;
  const report = audit(
    extractStandardProfileJobs(actualJson),
    extractStandardProfileJobs(referenceJson),
  );
  assert.ok(report.rows.some((row) =>
    row.track === 'Video Track 1 (PID 101)' &&
    row.variant === 'Variant 1 (PID 11)' &&
    row.parameter === 'bitrate' &&
    row.status === 'MISSING'));
  assert.ok(report.rows.some((row) => row.parameter === 'interlaceProgressive' && row.status === 'UNKNOWN'));
  assert.ok(report.rows.some((row) => row.parameter === 'drmEnabled' && row.status === 'UNKNOWN'));
  assert.equal(report.rows.some((row) =>
    row.track === 'Video Track 1 (PID 101)' &&
    row.variant === 'Variant 1 (PID 11)' &&
    (row.parameter === 'bitrate' || row.parameter === 'interlaceProgressive') &&
    row.status === 'PASS'), false);
  assert.ok(report.coverage.parameters.percentage < 100);
});

test('Business: category selection excludes disabled technical groups', () => {
  const jobs = extractStandardProfileJobs(makeJob('Filtered'));
  const report = runSmartAudit({
    mode: 'inspect',
    actualJobs: jobs,
    reference: null,
    categories: defaultCategories({ audio: false, output: false }),
  });
  assert.equal(report.rows.some((row) => row.category === 'audio' || row.category === 'output'), false);
  assert.ok(report.rows.some((row) => row.category === 'video'));
});

test('Business: full profile and audit exports preserve identity, coverage, status and omit sensitive payloads', () => {
  const input = makeJob('Safe display identity');
  const frozen = deepFreeze(input);
  const jobs = extractStandardProfileJobs(frozen);
  const report = audit(jobs, extractStandardProfileJobs(makeJob('Safe display identity')));
  const fullCsv = exportFullProfileCsv(jobs);
  const legacyCsv = exportLegacyAuditCsv('safe.json', jobs);
  const auditCsv = exportAuditReportCsv(report);
  const mismatchCsv = exportMismatchCsv(report);
  const json = exportAuditReportJson(report);

  assert.equal(Object.isFrozen(frozen), true);
  assert.ok(fullCsv.includes('programNumber'));
  assert.ok(legacyCsv.includes('Enabled Logos (Variant)'));
  assert.ok(legacyCsv.includes('Enabled Logos (Track)'));
  assert.ok(legacyCsv.includes('"Variant Index"'));
  assert.ok(legacyCsv.includes('"Bitrate"'));
  assert.ok(legacyCsv.includes('Multi TS'));
  assert.ok(auditCsv.includes('Job Coverage'));
  assert.ok(auditCsv.includes('hash-2'));
  assert.ok(mismatchCsv.includes('Status'));
  assert.ok(json.includes('"contentHash": "hash-2"'));
  for (const secret of ['private-job-id', 'private-input-url', 'private-output-url', 'private-output-secret', 'private-logo-name.png']) {
    assert.equal(fullCsv.includes(secret), false);
    assert.equal(legacyCsv.includes(secret), false);
    assert.equal(auditCsv.includes(secret), false);
    assert.equal(json.includes(secret), false);
  }
  assert.equal(JSON.stringify(input).includes('private-output-secret'), true);
});

test('Business: audit results keep ambiguous or missing Jobs incomplete', () => {
  const report = audit(
    extractStandardProfileJobs([makeJob('Only actual')]),
    extractStandardProfileJobs([makeJob('Expected A'), makeJob('Expected B')]),
  );
  assert.equal(report.coverage.jobs.percentage, 0);
  assert.ok(report.rows.some((row) =>
    row.entityType === 'job' &&
    (row.status === 'MISSING' || row.status === 'AMBIGUOUS')));
  assert.ok(report.summary.PASS < report.rows.length);
});

test('Live template: Smart Audit extraction covers every valid catalog Job, Track, Format and Muxer Profile', () => {
  const catalog = JSON.parse(readFileSync(new URL('../../public/templates/index.json', import.meta.url), 'utf8'));
  const root = new URL('../../public/templates/', import.meta.url);
  const validEntries = catalog.entries.filter((entry) => entry.validationStatus === 'valid');
  assert.ok(validEntries.length > 0);

  for (const entry of validEntries) {
    const url = new URL(entry.filename.split('/').map(encodeURIComponent).join('/'), root);
    const source = JSON.parse(readFileSync(url, 'utf8'));
    const sourceJobs = Array.isArray(source) ? source : [source];
    const extracted = extractStandardProfileJobs(source);
    assert.equal(extracted.length, sourceJobs.length, entry.filename);
    assert.equal(extracted.length, entry.jobCount, entry.filename);
    for (const [index, job] of sourceJobs.entries()) {
      const tracks = job.Device.Template.Tracks;
      const formats = job.Device.Template.FormatConfigurations ?? [];
      const profileCount = formats.reduce(
        (sum, format) => sum + (format.TSMuxer?.Profiles?.length ?? 0),
        0,
      );
      assert.equal(extracted[index].videoTracks.length, tracks.VideoTracks?.length ?? 0, entry.filename);
      assert.equal(extracted[index].audioTracks.length, tracks.AudioTracks?.length ?? 0, entry.filename);
      assert.equal(extracted[index].formatConfigurations?.length, formats.length, entry.filename);
      assert.equal(extracted[index].profiles.length, profileCount, entry.filename);
    }
  }
});

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}
