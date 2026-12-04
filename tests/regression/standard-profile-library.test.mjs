import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { compareJson } = require('../../src/lib/comparison/diff-engine.ts');
const { compareStandardProfileJobs } = require('../../src/lib/standard-profiles/compare.ts');
const {
  asJsonValue,
  createStandardProfileFromTemplate,
  extractStandardProfileJobs,
} = require('../../src/lib/standard-profiles/extractor.ts');
const { detectTemplateDrift } = require('../../src/lib/standard-profiles/drift.ts');
const {
  MAX_PROFILE_IMPORT_BYTES,
  exportStandardProfile,
  importStandardProfile,
} = require('../../src/lib/standard-profiles/import-export.ts');

function makeJob(name, codec, bitrate = 1000) {
  return {
    Name: name,
    UID: 'sensitive-job-identifier',
    Input: [{ Url: 'sensitive-input-url' }],
    Outputs: [{ Url: 'sensitive-output-url' }],
    State: { Credential: 'sensitive-credential' },
    Device: {
      Template: {
        Name: `${name} Template`,
        Tracks: {
          VideoTracks: [{
            Pid: 100,
            LogoInsertions: [{ Enable: false, FileName: 'not-exported.png' }],
            Variants: [{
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
            }],
          }],
          AudioTracks: [{
            Encoding: { Codec: 'AAC' },
            Language: 'eng',
            Pid: 200,
            Variants: [{ AACParameters: { BitRate: 128000, SampleRate: 48000 } }],
          }, {
            Encoding: { Codec: 'MPEG-L2' },
            Language: 'fra',
            Pid: 201,
            Variants: [{ MPEGL2Parameters: { Bitrates: { Stereo: 192000 } } }],
          }],
        },
        FormatConfigurations: [{
          Type: 'Multi TS',
          TSMuxer: {
            Profiles: [{
              TracksMapping: {
                VideoTrackList: [{ TrackIdx: 0, VariantIdx: 0 }],
                AudioTrackList: [{ TrackIdx: 0, VariantIdx: 0 }, { TrackIdx: 1, VariantIdx: 0 }],
              },
            }],
          },
        }],
      },
    },
  };
}

function sourceEntry(overrides = {}) {
  return {
    filename: 'synthetic.json',
    displayName: 'Synthetic',
    enabled: true,
    displayOrder: 1,
    fileSize: 100,
    contentHash: 'hash-1',
    jobCount: 1,
    detectedCodecs: ['H264'],
    validationStatus: 'valid',
    configuratorCompatible: true,
    templateRevision: 1,
    ...overrides,
  };
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

test('Business: extracts a root-object Job, all tracks and variants without mutating its source', () => {
  const source = deepFreeze(makeJob('Single AVC', 'H264'));
  const [job] = extractStandardProfileJobs(source);
  assert.equal(job.index, 0);
  assert.equal(job.name.value, 'Single AVC');
  assert.equal(job.templateName.value, 'Single AVC Template');
  assert.deepEqual(job.codecs, ['H264']);
  assert.equal(job.videoTracks.length, source.Device.Template.Tracks.VideoTracks.length);
  assert.equal(job.videoTracks[0].variants.length, source.Device.Template.Tracks.VideoTracks[0].Variants.length);
  assert.equal(job.audioTracks.length, source.Device.Template.Tracks.AudioTracks.length);
  assert.equal(job.audioTracks[1].variants.length, source.Device.Template.Tracks.AudioTracks[1].Variants.length);
  assert.equal(job.videoTracks[0].variants[0].parameters.gopSize.value, 50);
  assert.equal(job.videoTracks[0].variants[0].parameters.baseResolution.value, 'HD');
  assert.equal(job.audioTracks[0].variants[0].parameters['AACParameters.BitRate'].value, 128000);
  assert.equal(job.audioTracks[0].variants[0].parameters['MPEGL2Parameters.BitRate'].status, 'not-applicable');
  assert.equal(job.audioTracks[1].variants[0].parameters['MPEGL2Parameters.Bitrates'].value.Stereo, 192000);
  assert.equal(job.profiles.length, 1);
  assert.equal(job.profiles[0].parameters.outputType.value, 'Multi TS');
  assert.equal(job.profiles[0].parameters.profileName.status, 'missing');
  assert.equal(job.profiles[0].videoMappings[0].variantIndex.value, 0);
  assert.equal(Object.isFrozen(source), true);

  const snapshot = JSON.stringify(job);
  for (const sensitiveValue of ['sensitive-job-identifier', 'sensitive-input-url', 'sensitive-output-url', 'sensitive-credential', 'not-exported.png']) {
    assert.equal(snapshot.includes(sensitiveValue), false);
  }
});

test('Business: extracts every Job from root arrays including multiple Jobs with the same codec', () => {
  const jobs = extractStandardProfileJobs([
    makeJob('Primary AVC', 'AVC', 1000),
    makeJob('Secondary AVC', 'H264', 2000),
    makeJob('HEVC service', 'H265', 3000),
  ]);
  assert.deepEqual(jobs.map((job) => job.name.value), ['Primary AVC', 'Secondary AVC', 'HEVC service']);
  assert.deepEqual(jobs.map((job) => job.codecs), [['AVC'], ['H264'], ['H265']]);
  assert.equal(new Set(jobs.map((job) => job.id)).size, jobs.length);
});

test('Business: detects a technical change isolated to the second Job in a Multi-Job snapshot', () => {
  const sourceJobs = extractStandardProfileJobs([
    makeJob('Primary H264', 'H264', 1000),
    makeJob('Secondary H265', 'H265', 2000),
  ]);
  const currentJobs = extractStandardProfileJobs([
    makeJob('Primary H264', 'H264', 1000),
    makeJob('Secondary H265', 'H265', 2500),
  ]);
  const result = compareJson(asJsonValue(sourceJobs), asJsonValue(currentJobs));
  assert.equal(result.summary.Modified, 1);
  assert.ok(result.rows.some((row) =>
    row.path.startsWith('$[1]') && row.path.endsWith('.parameters.bitrate.value') && row.differenceType === 'Modified'));
});

test('Business: compares reordered profile Jobs by identity and reports unresolved ambiguity', () => {
  const source = extractStandardProfileJobs([
    makeJob('Encode H264', 'H264', 1000),
    makeJob('Encode H265', 'H265', 2000),
  ]);
  const reordered = extractStandardProfileJobs([
    makeJob('Encode H265', 'H265', 2000),
    makeJob('Encode H264', 'H264', 1000),
  ]);
  const reorderedResult = compareStandardProfileJobs(source, reordered);
  assert.equal(reorderedResult.jobOverview.pairedJobs, 2);
  assert.equal(reorderedResult.jobOverview.comparisonCoverage, 100);
  assert.equal(reorderedResult.summary.Modified, 0);
  assert.deepEqual(
    reorderedResult.jobOverview.entries.map(({ sourceIndex, referenceIndex }) => [sourceIndex, referenceIndex]),
    [[0, 1], [1, 0]],
  );

  const duplicate = extractStandardProfileJobs([makeJob('Duplicate', 'H264'), makeJob('Duplicate', 'H264')]);
  const ambiguous = compareStandardProfileJobs(duplicate, duplicate);
  assert.equal(ambiguous.jobOverview.pairedJobs, 0);
  assert.equal(ambiguous.jobOverview.comparisonCoverage, 0);
  assert.equal(ambiguous.jobOverview.ambiguousJobs, 4);
});

test('Business: preserves Missing, Unknown, null and unsupported technical semantics', () => {
  const job = makeJob('Missing fields', 'H264');
  delete job.Name;
  job.Device.Template.Tracks.VideoTracks[0].Variants[0].Encoding.Bitrate = null;
  const [profile] = extractStandardProfileJobs(job);
  assert.equal(profile.name.status, 'missing');
  assert.equal(profile.videoTracks[0].variants[0].parameters.bitrate.status, 'known');
  assert.equal(profile.videoTracks[0].variants[0].parameters.bitrate.value, null);
  assert.equal(profile.videoTracks[0].variants[0].parameters.cpuTuning.status, 'missing');
  assert.equal(profile.videoTracks[0].variants[0].parameters.interlaceProgressive.status, 'unknown');
  assert.equal(profile.drmEnabled.status, 'unknown');
});

test('Business: rejects unsupported Jobs rather than silently dropping them', () => {
  assert.throws(() => extractStandardProfileJobs([]), /no Jobs/i);
  assert.throws(() => extractStandardProfileJobs([{ Name: 'Unsupported' }]), /Device\.Template/);
  assert.throws(() => extractStandardProfileJobs([makeJob('Valid', 'H264'), { Name: 'Unsupported' }]), /Job at \$\[1\]/);
});

test('Business: extracts a personal snapshot with source revision and supports import/export round-trip', () => {
  const profile = createStandardProfileFromTemplate(
    [makeJob('Profile H264', 'H264')],
    sourceEntry(),
    {
      standardId: 'standard-1',
      standardName: 'Synthetic Standard',
      serviceType: 'Broadcast',
      description: 'Local test profile',
      now: '2025-01-02T03:04:05.000Z',
    },
  );
  assert.equal(profile.templateSource.contentHash, 'hash-1');
  assert.equal(profile.templateSource.templateRevision, 1);
  assert.equal(profile.approvalStatus, 'draft');
  assert.deepEqual(importStandardProfile(exportStandardProfile(profile)), profile);
});

test('Business: validates imports and enforces the local import size limit', () => {
  assert.throws(() => importStandardProfile('{'), /not valid JSON/);
  assert.throws(
    () => importStandardProfile(' '.repeat(MAX_PROFILE_IMPORT_BYTES + 1)),
    /5 MB limit/,
  );
  assert.throws(() => importStandardProfile(JSON.stringify({ schemaVersion: 1 })));
});

test('Business: detects source update, rename, missing and ambiguous states without altering approved snapshots', () => {
  const profile = createStandardProfileFromTemplate(
    [makeJob('Approved', 'H264')],
    sourceEntry(),
    {
      standardId: 'approved-standard',
      standardName: 'Approved Standard',
      serviceType: '',
      description: '',
      now: '2025-01-02T03:04:05.000Z',
    },
  );
  profile.approvalStatus = 'approved';
  const approvedSnapshot = JSON.stringify(profile);

  assert.equal(detectTemplateDrift(profile, [sourceEntry()]).status, 'current');
  assert.equal(detectTemplateDrift(profile, [sourceEntry({ contentHash: 'hash-2', templateRevision: 2 })]).status, 'source-updated');
  assert.equal(detectTemplateDrift(profile, [sourceEntry({ filename: 'renamed.json' })]).status, 'source-renamed');
  assert.equal(detectTemplateDrift(profile, []).status, 'source-missing');
  assert.equal(detectTemplateDrift(profile, [
    sourceEntry({ filename: 'renamed-a.json' }),
    sourceEntry({ filename: 'renamed-b.json' }),
  ]).status, 'source-ambiguous');
  assert.equal(JSON.stringify(profile), approvedSnapshot);
});

test('Live template: profile extraction accounts for every valid shared-catalog Job and track', () => {
  const catalogUrl = new URL('../../public/templates/index.json', import.meta.url);
  const catalog = JSON.parse(readFileSync(catalogUrl, 'utf8'));
  const validEntries = catalog.entries.filter((entry) => entry.validationStatus === 'valid');
  assert.ok(validEntries.length > 0);

  for (const entry of validEntries) {
    const templateUrl = new URL(
      entry.filename.split('/').map(encodeURIComponent).join('/'),
      new URL('../../public/templates/', import.meta.url),
    );
    const source = JSON.parse(readFileSync(templateUrl, 'utf8'));
    const jobs = Array.isArray(source) ? source : [source];
    const profiles = extractStandardProfileJobs(source);
    assert.equal(profiles.length, jobs.length, entry.filename);
    assert.equal(profiles.length, entry.jobCount, entry.filename);

    profiles.forEach((profile, jobIndex) => {
      const tracks = jobs[jobIndex]?.Device?.Template?.Tracks ?? {};
      assert.equal(profile.videoTracks.length, Array.isArray(tracks.VideoTracks) ? tracks.VideoTracks.length : 0, entry.filename);
      assert.equal(profile.audioTracks.length, Array.isArray(tracks.AudioTracks) ? tracks.AudioTracks.length : 0, entry.filename);
      for (const [trackIndex, track] of (tracks.VideoTracks ?? []).entries()) {
        assert.equal(profile.videoTracks[trackIndex].variants.length, Array.isArray(track.Variants) ? track.Variants.length : 0, entry.filename);
      }
    });

    const snapshot = JSON.stringify(profiles);
    assert.equal(snapshot.includes('"Outputs"'), false, entry.filename);
    assert.equal(snapshot.includes('"Input"'), false, entry.filename);
    assert.equal(snapshot.includes('"State"'), false, entry.filename);
  }
});
