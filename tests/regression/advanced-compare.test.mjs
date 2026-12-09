import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { compareJson, selectLegacyArrayRoot } = require('../../src/lib/comparison/diff-engine.ts');
const { applyIgnoreRules } = require('../../src/lib/comparison/diff-engine.ts');
const { compareTitanJobs, extractTitanJobs } = require('../../src/lib/comparison/job-matching.ts');
const {
  DEFAULT_IGNORED_PATHS,
  IGNORE_PRESETS,
  resetDefaultIgnoredPaths,
} = require('../../src/lib/comparison/ignore-presets.ts');
const { extractConfigurationPatch } = require('../../src/lib/comparison/patch.ts');
const {
  MAX_JSON_FILE_BYTES,
  MAX_JSON_NODES,
  JsonInputError,
  parseJsonDocument,
  validateExactIgnorePath,
  validateIgnorePath,
  jsonPathPatternMatches,
  wildcardArrayIndexes,
} = require('../../src/lib/comparison/json-utils.ts');
const {
  createCsvDifferenceReport,
  createJsonDifferenceReport,
} = require('../../src/lib/comparison/export.ts');

test('Business: TITAN runtime filters are enabled by default and optional filters remain unchecked', () => {
  assert.deepEqual(DEFAULT_IGNORED_PATHS.sort(), [
    '$[*].Device.Template.UID',
    '$[*].LoadMessage',
    '$[*].Loads',
    '$[*].State',
    '$[*].ThumbnailUrl',
    '$[*].UID',
  ].sort());
  for (const label of [
    'Logos',
    'Video Input PID',
    'Audio Input PID',
    'Advanced Audio Configuration',
  ]) {
    assert.equal(IGNORE_PRESETS.find((preset) => preset.label === label)?.defaultIgnored, false);
  }
  const reset = resetDefaultIgnoredPaths(['$.custom.path', '$[*].Logos']);
  assert.equal(reset.includes('$.custom.path'), true);
  assert.equal(reset.includes('$[*].Logos'), false);
  assert.deepEqual(reset.filter((path) => DEFAULT_IGNORED_PATHS.includes(path)).sort(), [...DEFAULT_IGNORED_PATHS].sort());
});

test('Business: default runtime filters isolate runtime and generated identifiers from configuration', () => {
  const source = {
    UID: 'runtime-job-a',
    State: {
      StreamInfo: { Resolution: '2560x1440', FrameRate: 59.94, PID: 257, Bitrate: 9000000 },
      EtrStatistics: { PIDErrors: 12 },
      Statistics: { OutputBitrates: [1] },
      AudioLevels: [-10],
      Latency: 300,
      ActiveOutputIndexes: [0],
      State: 'Encoding',
      Monitoring: 'Online',
      VideoQualities: [95],
    },
    LoadMessage: 'changed',
    Loads: [50],
    ThumbnailUrl: 'synthetic-a',
    Device: { Template: {
      UID: 'template-a',
      Name: 'Template',
      GlobalConfiguration: { AdvancedAudioConfiguration: { Loudness: true } },
    } },
    Input: [{ IPInputList: [{ Url: 'udp://source', Interface: 'src', Mode: 'Default', Codec: 'Auto', FrameSize: { Width: 1920 }, Bitrate: 40000000 }] }],
    DRM: true,
  };
  const reference = structuredClone(source);
  reference.UID = 'runtime-job-b';
  reference.State.StreamInfo.Resolution = '1920x1080';
  reference.State.StreamInfo.FrameRate = 50;
  reference.State.StreamInfo.PID = 110;
  reference.State.StreamInfo.Bitrate = 10000000;
  reference.State.EtrStatistics.PIDErrors = 0;
  reference.State.Statistics.OutputBitrates = [2];
  reference.State.AudioLevels = [-20];
  reference.State.Latency = 100;
  reference.State.ActiveOutputIndexes = [1];
  reference.State.State = 'Stopped';
  reference.State.Monitoring = 'Offline';
  reference.State.VideoQualities = [100];
  reference.LoadMessage = 'original';
  reference.Loads = [10];
  reference.ThumbnailUrl = 'synthetic-b';
  reference.Device.Template.UID = 'template-b';
  reference.Input[0].IPInputList[0].FrameSize.Width = 1280;
  reference.Input[0].IPInputList[0].Bitrate = 20000000;
  reference.DRM = false;

  const result = compareJson(source, reference, DEFAULT_IGNORED_PATHS);
  const paths = result.rows.map((row) => row.path);
  assert.equal(paths.includes('$.State'), false);
  assert.equal(paths.some((path) => path.startsWith('$.State')), false);
  assert.equal(paths.some((path) => path.endsWith('.LoadMessage')), false);
  assert.equal(paths.some((path) => path.endsWith('.Loads')), false);
  assert.equal(paths.some((path) => path.endsWith('.ThumbnailUrl')), false);
  assert.equal(paths.some((path) => path === '$.UID'), false);
  assert.equal(paths.some((path) => path === '$.Device.Template.UID'), false);
  assert.equal(paths.includes('$.Input[0].IPInputList[0].FrameSize.Width'), true);
  assert.equal(paths.includes('$.Input[0].IPInputList[0].Bitrate'), true);
  assert.equal(paths.includes('$.DRM'), true);
});

test('Business: optional PID and advanced audio filters keep structural differences visible', () => {
  const source = [{
    Mapping: {
      PidMappingList: [{
        VideoInputTrack: [{ ID: 257, Codec: 'AVC' }],
        AudioInputTrack: [{ ID: 256, Language: 'eng' }],
      }],
    },
    Device: { Template: { GlobalConfiguration: { AdvancedAudioConfiguration: { Loudness: true } } } },
    Input: [{ IPInputList: [{ Url: 'main' }, { Url: 'backup' }] }],
  }];
  const reference = structuredClone(source);
  reference[0].Mapping.PidMappingList[0].VideoInputTrack[0].ID = 110;
  reference[0].Mapping.PidMappingList[0].AudioInputTrack[0].ID = 111;
  delete reference[0].Device.Template.GlobalConfiguration.AdvancedAudioConfiguration;
  reference[0].Input[0].IPInputList.pop();

  const raw = compareJson(source, reference);
  assert.equal(raw.rows.some((row) => row.path.endsWith('VideoInputTrack[0].ID')), true);
  assert.equal(raw.rows.some((row) => row.path.endsWith('AudioInputTrack[0].ID')), true);
  assert.equal(raw.rows.some((row) => row.path.endsWith('AdvancedAudioConfiguration')), true);

  const optionalPaths = IGNORE_PRESETS
    .filter((preset) => preset.group === 'Optional')
    .map((preset) => preset.path);
  const filtered = compareJson(source, reference, [
    ...optionalPaths,
    '$[*].Input[*].IPInputList[*].Url',
  ]);
  assert.equal(filtered.rows.some((row) => row.path.endsWith('VideoInputTrack[0].ID')), false);
  assert.equal(filtered.rows.some((row) => row.path.endsWith('AudioInputTrack[0].ID')), false);
  assert.equal(filtered.rows.some((row) => row.path.endsWith('AdvancedAudioConfiguration')), false);
  assert.equal(filtered.rows.some((row) => row.path === '$[0].Input[0].IPInputList[1]'), true);
});

test('Business: configuration patch always excludes runtime even when runtime filters are unchecked', () => {
  const source = {
    UID: 'job-a',
    State: { State: 'Encoding', Statistics: { Bitrate: 1 } },
    LoadMessage: 'loading',
    Loads: [1],
    ThumbnailUrl: 'a',
    Device: { Template: { UID: 'template-a', Name: 'configured-template' } },
    Input: [{ IPInputList: [{ Url: 'udp://new' }] }],
  };
  const reference = {
    UID: 'job-b',
    State: { State: 'Stopped', Statistics: { Bitrate: 2 } },
    LoadMessage: 'stopped',
    Loads: [2],
    ThumbnailUrl: 'b',
    Device: { Template: { UID: 'template-b', Name: 'old-template' } },
    Input: [{ IPInputList: [{ Url: 'udp://old' }] }],
  };
  const patch = extractConfigurationPatch(compareJson(source, reference).rows);
  assert.deepEqual(patch.map((entry) => entry.path), [
    '$.Device.Template.Name',
    '$.Input[0].IPInputList[0].Url',
  ]);
});

test('Business: missing tracks, profiles and destinations remain visible with value filters', () => {
  const source = {
    VideoTracks: [{ Name: 'video-a' }],
    AudioTracks: [{ Name: 'audio-a' }, { Name: 'audio-b' }],
    Outputs: [{ Outputs: [{ Url: 'main' }, { Url: 'backup' }] }],
    Profiles: [{ Name: 'p1' }, { Name: 'p2' }],
  };
  const reference = structuredClone(source);
  reference.VideoTracks.pop();
  reference.AudioTracks.pop();
  reference.Outputs[0].Outputs.pop();
  reference.Profiles.pop();
  const result = compareJson(source, reference, [
    '$[*].Mapping.PidMappingList[*].VideoInputTrack[*].ID',
    '$[*].Mapping.PidMappingList[*].AudioInputTrack[*].ID',
    '$[*].Outputs[*][*].Outputs[*].Url',
  ]);
  assert.equal(result.rows.some((row) => row.path === '$.AudioTracks[1]'), true);
  assert.equal(result.rows.some((row) => row.path === '$.VideoTracks[0]'), true);
  assert.equal(result.rows.some((row) => row.path === '$.Outputs[0].Outputs[1]'), true);
  assert.equal(result.rows.some((row) => row.path === '$.Profiles[1]'), true);
});
const {
  sanitizeTitanDevices,
  syntheticTitanJobConfiguration,
  syntheticTitanJobs,
} = require('../../src/modules/titan-configuration/application/synthetic-provider.ts');

test('Business: TITAN configuration selector is inventory-backed and sanitized', () => {
  const inventory = [
    {
      id: 'hcm-titan-2', displayName: 'HCM TITAN 2', site: 'HCM',
      productFamily: 'TITAN Live', managementAddress: '198.51.100.2',
    },
    {
      id: 'hn-nea', displayName: 'HN NEA', site: 'HN',
      productFamily: 'NEA-Live', managementAddress: '198.51.100.3',
    },
    {
      id: 'hn-titan-1', displayName: 'HN TITAN 1', site: 'HN',
      productFamily: 'TITAN Edge', managementAddress: '198.51.100.1',
    },
  ];
  const result = sanitizeTitanDevices(inventory);
  assert.deepEqual(result.map((device) => device.uid), ['hcm-titan-2']);
  assert.equal(JSON.stringify(result).includes('198.51.100'), false);
});

test('Business: synthetic TITAN Jobs use stable UIDs and defer full JSON generation', () => {
  const first = syntheticTitanJobs('hn-titan-1');
  const second = syntheticTitanJobs('hn-titan-1');
  assert.deepEqual(first, second);
  assert.deepEqual(first.map(({ name, state }) => ({ name, state })), [
    { name: 'Synthetic Primary H264', state: 'Running' },
    { name: 'Synthetic Backup H265', state: 'Stopped' },
  ]);
  assert.equal(syntheticTitanJobConfiguration('hn-titan-1', 'missing'), null);
  const configuration = syntheticTitanJobConfiguration('hn-titan-1', first[0].uid);
  assert.equal(configuration?.uid, first[0].uid);
  assert.equal(configuration?.value[0].Name, first[0].name);
});

test('Business: identical JSON and object key order produce only matched rows', () => {
  const first = compareJson({ b: 2, a: { x: true } }, { a: { x: true }, b: 2 });
  assert.deepEqual(first.summary, {
    totalCompared: 2,
    Matched: 2,
    Modified: 0,
    Added: 0,
    Removed: 0,
    'Type Changed': 0,
  });
  assert.equal(first.rows.every((row) => row.differenceType === 'Matched'), true);
});

test('Business: reports modified, added, removed, and type-changed values distinctly', () => {
  const result = compareJson(
    { keep: 'old', remove: 1, change: 0 },
    { keep: 'new', add: false, change: '0' },
  );
  assert.deepEqual(
    result.rows.map(({ path, differenceType }) => [path, differenceType]),
    [
      ['$.add', 'Added'],
      ['$.change', 'Type Changed'],
      ['$.keep', 'Modified'],
      ['$.remove', 'Removed'],
    ],
  );
  assert.equal(result.summary.totalCompared, 4);
});

test('Business: compares nested objects and preserves array order', () => {
  const result = compareJson(
    { nested: { list: ['first', 'second'] } },
    { nested: { list: ['second', 'first'] } },
  );
  assert.deepEqual(
    result.rows.map(({ path, differenceType }) => [path, differenceType]),
    [
      ['$.nested.list[0]', 'Modified'],
      ['$.nested.list[1]', 'Modified'],
    ],
  );
});

test('Business: reports array elements added or removed by index and escapes object paths', () => {
  const result = compareJson(
    { list: [1, 2], 'key.with.dot': true },
    { list: [1], 'key.with.dot': false },
  );
  assert.deepEqual(
    result.rows.map(({ path, differenceType }) => [path, differenceType]),
    [
      ['$["key.with.dot"]', 'Modified'],
      ['$.list[0]', 'Matched'],
      ['$.list[1]', 'Removed'],
    ],
  );
  assert.equal(validateExactIgnorePath('$["key.with.dot"]'), '$["key.with.dot"]');
  assert.throws(() => validateExactIgnorePath('$.list[*]'), /Wildcard/);
});

test('Business: distinguishes null, missing, false, zero, and empty string', () => {
  const result = compareJson(
    { nullValue: null, falseValue: false, zeroValue: 0, emptyValue: '' },
    { falseValue: false, zeroValue: 0, emptyValue: '' },
  );
  assert.equal(result.rows.find((row) => row.path === '$.nullValue')?.differenceType, 'Removed');
  assert.equal(result.rows.find((row) => row.path === '$.falseValue')?.differenceType, 'Matched');
  assert.equal(result.rows.find((row) => row.path === '$.zeroValue')?.differenceType, 'Matched');
  assert.equal(result.rows.find((row) => row.path === '$.emptyValue')?.differenceType, 'Matched');

  const nullVsMissing = compareJson({ value: null }, {});
  assert.equal(nullVsMissing.rows[0].sourcePresent, true);
  assert.equal(nullVsMissing.rows[0].sourceValue, null);
  assert.equal(nullVsMissing.rows[0].referencePresent, false);
});

test('Business: ignore rules match exact paths and count ignored leaf values', () => {
  const source = { network: { address: '192.0.2.1', mask: 24 }, active: true };
  const reference = { network: { address: '192.0.2.2', mask: 24 }, active: false };
  const exact = compareJson(source, reference, ['$.network.address']);
  assert.equal(exact.ignoredValueCount, 1);
  assert.deepEqual(exact.rows.map((row) => row.path), ['$.active', '$.network.mask']);

  const subtree = compareJson(source, reference, ['$.network']);
  assert.equal(subtree.ignoredValueCount, 2);
  assert.deepEqual(subtree.rows.map((row) => row.path), ['$.active']);
});

test('Business: path-token wildcard rules match nested arrays without matching unrelated Url fields', () => {
  const pattern = '$[*].Outputs[*][*].Outputs[*].Url';
  assert.equal(
    jsonPathPatternMatches(pattern, '$[0].Outputs[0][0].Outputs[0].Url'),
    true,
  );
  assert.equal(
    jsonPathPatternMatches(pattern, '$[1].Outputs[0][5].Outputs[0].Url'),
    true,
  );
  assert.equal(jsonPathPatternMatches(pattern, '$.Outputs[0][5].Outputs[0].Url'), true);
  assert.equal(jsonPathPatternMatches(pattern, '$[0].Device.Input.Url'), false);
  assert.equal(
    wildcardArrayIndexes('$[0].Outputs[0][1].Outputs[0].Url'),
    '$[*].Outputs[*][*].Outputs[*].Url',
  );
  assert.equal(validateIgnorePath(pattern, true), pattern);
  assert.throws(() => validateExactIgnorePath(pattern), /Wildcard/);
});

test('Business: overlapping wildcard rules count ignored paths once and retain ignored values for review', () => {
  const source = {
    Jobs: [{
      Outputs: [[{ Outputs: [{ Url: 'output-a', Interface: 'if-a' }] }]],
      Other: { Url: 'keep-a' },
    }],
  };
  const reference = {
    Jobs: [{
      Outputs: [[{ Outputs: [{ Url: 'output-b', Interface: 'if-b' }] }]],
      Other: { Url: 'keep-b' },
    }],
  };
  const raw = compareJson(source, reference);
  const ignored = applyIgnoreRules(raw, [
    '$.Jobs[*].Outputs[*][*].Outputs[*]',
    '$.Jobs[*].Outputs[*][*].Outputs[*].Url',
  ]);
  assert.equal(ignored.ignoredRows.length, 2);
  assert.equal(ignored.ignoredValueCount, 2);
  assert.equal(ignored.rows.some((row) => row.path === '$.Jobs[0].Other.Url'), true);
  assert.equal(ignored.ignoredRows.every((row) => row.ignoredByRule.length > 0), true);
});

test('Business: wildcard Job rules follow source and reference paths after Job reordering without changing coverage', () => {
  const source = [
    makeJob('Encode H264', 'Profile H264', 'source-a'),
    makeJob('Encode H265', 'Profile H265', 'source-b'),
  ];
  const reference = [source[1], source[0]];
  const result = compareTitanJobs(source, reference, ['$[*].Name']);
  assert.equal(result.jobOverview.pairedJobs, 2);
  assert.equal(result.jobOverview.comparisonCoverage, 100);
  assert.equal(result.ignoredValueCount, 2);
  assert.equal(result.ignoredRows.length, 2);
  assert.equal(result.rows.some((row) => row.logicalPath === '$.Name'), false);
});

test('Business: rejects invalid and oversized JSON and enforces nesting limits', () => {
  assert.throws(() => parseJsonDocument('{'), (error) =>
    error instanceof JsonInputError && error.code === 'invalid-json');
  assert.throws(
    () => parseJsonDocument(`"${'x'.repeat(MAX_JSON_FILE_BYTES)}"`),
    (error) => error instanceof JsonInputError && error.code === 'file-too-large',
  );

  let deeplyNested = '0';
  for (let index = 0; index < 130; index += 1) deeplyNested = `[${deeplyNested}]`;
  assert.throws(() => parseJsonDocument(deeplyNested), (error) =>
    error instanceof JsonInputError && error.code === 'json-too-deep');

  const tooManyValues = `[${new Array(MAX_JSON_NODES).fill('0').join(',')}]`;
  assert.throws(() => parseJsonDocument(tooManyValues), (error) =>
    error instanceof JsonInputError && error.code === 'json-too-complex');
});

test('Business: compares a large synthetic document without dropping values', () => {
  const source = Object.fromEntries(Array.from({ length: 20_000 }, (_, index) => [`key${index}`, index]));
  const reference = { ...source, key19999: -1 };
  const result = compareJson(source, reference);
  assert.equal(result.summary.totalCompared, 20_000);
  assert.equal(result.summary.Modified, 1);
  assert.equal(result.summary.Matched, 19_999);
});

test('Business: exports structured CSV and JSON reports', () => {
  const rows = compareJson({ value: 'source' }, { value: 'reference' }).rows;
  const csv = createCsvDifferenceReport(rows);
  assert.match(csv, /"Job Identifier","Job ID","Source Job","Reference Job","Codec","JSON Path","Source JSON Path","Reference JSON Path"/);
  assert.match(csv, /"\$\.value","\$\.value","\$\.value","value","""source""","""reference""","Modified","string",""/);

  const report = createJsonDifferenceReport(rows, {
    mode: 'file-file',
    sourceLabel: 'source.json',
    referenceLabel: 'reference.json',
    ignoredPaths: [],
  });
  assert.equal(report.rows.length, 1);
  assert.equal(report.summary.Modified, 1);
  assert.equal(report.metadata.mode, 'file-file');
  assert.ok(Number.isFinite(Date.parse(report.metadata.generatedAt)));
});

test('Business: CSV export neutralizes formula-leading text with whitespace and control prefixes', () => {
  const csv = createCsvDifferenceReport([], undefined, [], [{
    id: 'formula-row',
    path: '$.Name',
    sourcePath: '$.Name',
    referencePath: '$.Name',
    parameterName: '\t@SUM(1,1)',
    sourceJob: '\u0000=2+2',
    sourcePresent: true,
    sourceValue: 'safe',
    referencePresent: true,
    referenceValue: 'changed',
    differenceType: 'Modified',
    valueType: 'string',
    jobIdentifier: ' =1+1',
    ignoredByRule: ['$.Name'],
  }]);

  assert.ok(csv.includes(`"'\t@SUM(1,1)"`));
  assert.ok(csv.includes(`"'\u0000=2+2"`));
  assert.ok(csv.includes(`"' =1+1"`));
});

test('Business: File vs Template retains legacy first-root-array-item comparison semantics', () => {
  const source = selectLegacyArrayRoot([{ value: 1 }, { value: 2 }]);
  const reference = selectLegacyArrayRoot([{ value: 1 }, { value: 3 }]);
  const result = compareJson(source, reference);
  assert.equal(result.summary.totalCompared, 1);
  assert.equal(result.summary.Matched, 1);
  assert.throws(() => selectLegacyArrayRoot([]), /first item/);
});

function makeJob(name, templateName, value, codec = '') {
  return {
    Name: name,
    Device: { Template: { Name: templateName } },
    Configuration: { value, codec },
  };
}

function makeProfileJob(name, templateName, codec, options = {}) {
  const trackCount = options.trackCount ?? 1;
  const videoTracks = Array.from({ length: trackCount }, (_, index) => ({
    Variants: [{
      Encoding: {
        Codec: codec,
        Bitrate: options.bitrate ?? 1000 + index,
        GopParameters: { GopSize: options.gop ?? 10 },
      },
    }],
  }));
  return {
    Name: name,
    Device: {
      Template: {
        Name: templateName,
        Tracks: { VideoTracks: videoTracks, AudioTracks: [] },
        FormatConfigurations: [{
          Type: 'Multi TS',
          TSMuxer: {
            Profiles: [{
              TracksMapping: {
                VideoTrackList: [{ TrackIdx: 0, VariantIdx: 0 }],
                AudioTrackList: [],
              },
            }],
          },
        }],
      },
    },
  };
}

test('Business: pairs a single root-object Job by identifiers', () => {
  const result = compareTitanJobs(
    makeJob('Encode H264', 'Profile H264', 10),
    makeJob('Encode H264', 'Profile H264', 10),
  );
  assert.equal(result.jobOverview.pairedJobs, 1);
  assert.equal(result.jobOverview.comparisonCoverage, 100);
  assert.equal(result.jobOverview.entries[0].codec, 'AVC/H264');
  assert.equal(result.summary.Modified, 0);
});

test('Business: detects changes in the second Job even when the first Job matches', () => {
  const source = [
    makeJob('Encode H264', 'Profile H264', 10),
    makeJob('Encode H265', 'Profile H265', 20),
  ];
  const reference = [
    makeJob('Encode H264', 'Profile H264', 10),
    makeJob('Encode H265', 'Profile H265', 21),
  ];
  const result = compareTitanJobs(source, reference);
  assert.equal(result.jobOverview.pairedJobs, 2);
  assert.equal(result.summary.totalCompared, 8);
  assert.equal(result.summary.Modified, 1);
  assert.equal(result.rows.find((row) => row.differenceType === 'Modified').sourcePath, '$[1].Configuration.value');
  assert.equal(result.rows.find((row) => row.differenceType === 'Modified').referencePath, '$[1].Configuration.value');
});

test('Business: pairs H264 and H265 Jobs after root-array reordering without index matching', () => {
  const source = [
    makeJob('Encode H264', 'Profile H264', 'avc'),
    makeJob('Encode H265', 'Profile H265', 'hevc'),
  ];
  const reference = [source[1], source[0]];
  const result = compareTitanJobs(source, reference);
  assert.equal(result.jobOverview.pairedJobs, 2);
  assert.deepEqual(
    result.jobOverview.entries.map(({ sourceIndex, referenceIndex }) => [sourceIndex, referenceIndex]),
    [[0, 1], [1, 0]],
  );
  assert.equal(result.summary.Modified, 0);
  const h264ValueRow = result.rows.find((row) =>
    row.sourceJob === 'Encode H264' && row.sourcePath.endsWith('.Configuration.value'));
  assert.equal(h264ValueRow.sourcePath, '$[0].Configuration.value');
  assert.equal(h264ValueRow.referencePath, '$[1].Configuration.value');
});

test('Business: recognizes codec tokens separated by underscores in Job identifiers', () => {
  const result = compareTitanJobs(
    [
      makeJob('Encode_H264_Profile_A', 'Template_H264_A', 1),
      makeJob('Encode_H265_Profile_A', 'Template_H265_A', 2),
    ],
    [
      makeJob('Encode_H265_Profile_A', 'Template_H265_A', 2),
      makeJob('Encode_H264_Profile_A', 'Template_H264_A', 1),
    ],
  );
  assert.equal(result.jobOverview.pairedJobs, 2);
  assert.deepEqual(result.jobOverview.entries.map((entry) => entry.codec), ['AVC/H264', 'HEVC/H265']);
});

test('Business: detects isolated AVC and HEVC Job changes', () => {
  const source = [
    makeJob('Encode H264', 'Profile H264', 1),
    makeJob('Encode H265', 'Profile H265', 2),
  ];
  const avcChanged = compareTitanJobs(
    source,
    [makeJob('Encode H264', 'Profile H264', 3), source[1]],
  );
  const hevcChanged = compareTitanJobs(
    source,
    [source[0], makeJob('Encode H265', 'Profile H265', 4)],
  );
  assert.equal(avcChanged.summary.Modified, 1);
  assert.equal(avcChanged.rows.find((row) => row.differenceType === 'Modified').codec, 'AVC/H264');
  assert.equal(hevcChanged.summary.Modified, 1);
  assert.equal(hevcChanged.rows.find((row) => row.differenceType === 'Modified').codec, 'HEVC/H265');
});

test('Business: reports unmatched Jobs and incomplete coverage when Job counts differ', () => {
  const source = [
    makeJob('Encode H264', 'Profile H264', 1),
    makeJob('Encode H265', 'Profile H265', 2),
  ];
  const result = compareTitanJobs(source, [source[0]]);
  assert.equal(result.jobOverview.pairedJobs, 1);
  assert.equal(result.jobOverview.unmatchedSourceJobs, 1);
  assert.equal(result.jobOverview.unmatchedReferenceJobs, 0);
  assert.equal(result.jobOverview.comparisonCoverage, 67);
  assert.equal(result.jobOverview.entries.some((entry) => entry.status === 'unmatched-source'), true);

  const missingAtSource = compareTitanJobs([source[0]], source);
  assert.equal(missingAtSource.jobOverview.unmatchedSourceJobs, 0);
  assert.equal(missingAtSource.jobOverview.unmatchedReferenceJobs, 1);
  assert.equal(missingAtSource.jobOverview.comparisonCoverage, 67);
});

test('Business: matches multiple Jobs with the same codec using their identifiers', () => {
  const result = compareTitanJobs(
    [
      makeJob('Main H264', 'Main Profile H264', 1),
      makeJob('Backup H264', 'Backup Profile H264', 2),
    ],
    [
      makeJob('Backup H264', 'Backup Profile H264', 2),
      makeJob('Main H264', 'Main Profile H264', 1),
    ],
  );
  assert.equal(result.jobOverview.pairedJobs, 2);
  assert.equal(result.jobOverview.comparisonCoverage, 100);
  assert.deepEqual(
    result.jobOverview.entries.map(({ sourceIndex, referenceIndex }) => [sourceIndex, referenceIndex]),
    [[0, 1], [1, 0]],
  );
});

test('Business: marks duplicate identity candidates ambiguous until manually mapped', () => {
  const duplicate = makeJob('Duplicate H264', 'Duplicate Profile H264', 1);
  const ambiguous = compareTitanJobs([duplicate, duplicate], [duplicate, duplicate]);
  assert.equal(ambiguous.jobOverview.pairedJobs, 0);
  assert.equal(ambiguous.jobOverview.ambiguousJobs, 4);
  assert.equal(ambiguous.jobOverview.comparisonCoverage, 0);

  const mapped = compareTitanJobs(
    [duplicate, duplicate],
    [duplicate, duplicate],
    [],
    [{ sourceIndex: 0, referenceIndex: 1 }, { sourceIndex: 1, referenceIndex: 0 }],
  );
  assert.equal(mapped.jobOverview.pairedJobs, 2);
  assert.equal(mapped.jobOverview.comparisonCoverage, 100);
  assert.equal(mapped.jobOverview.entries.every((entry) => entry.matchMethod === 'Manual'), true);
  assert.throws(() => compareTitanJobs(
    [duplicate],
    [duplicate],
    [],
    [{ sourceIndex: 0, referenceIndex: 0 }, { sourceIndex: 0, referenceIndex: 0 }],
  ), /one manual mapping/);
});

test('Business: matches renamed Jobs by verified codec and structure despite bitrate and GOP changes', () => {
  const source = makeProfileJob('Generated Job A', 'Generated Template A', 'HEVC', {
    bitrate: 1200,
    gop: 12,
  });
  const reference = makeProfileJob('Reference Job B', 'Reference Template B', 'H.265', {
    bitrate: 900,
    gop: 15,
  });
  const result = compareTitanJobs(source, reference);
  assert.equal(result.jobOverview.pairedJobs, 1);
  assert.equal(result.jobOverview.entries[0].matchMethod, 'Verified Codec + Structure');
  assert.equal(result.jobOverview.entries[0].sourceCodec, 'HEVC/H265');
  assert.equal(result.jobOverview.entries[0].referenceCodec, 'HEVC/H265');
  assert.equal(result.jobOverview.entries[0].sourceProfileCount, 1);
  assert.equal(result.summary.Modified > 0, true);
});

test('Business: matches reordered HEVC and MPEG-4 Jobs without equating MPEG-4 to AVC', () => {
  const source = [
    makeProfileJob('Generated HEVC', 'Generated HEVC Template', 'HEVC'),
    makeProfileJob('Generated MPEG4', 'Generated MPEG4 Template', 'MPEG-4'),
  ];
  const reference = [
    makeProfileJob('Reference MPEG4', 'Reference MPEG4 Template', 'MPEG-4'),
    makeProfileJob('Reference H265', 'Reference H265 Template', 'H.265'),
  ];
  const result = compareTitanJobs(source, reference);
  assert.equal(result.jobOverview.pairedJobs, 2);
  assert.deepEqual(
    result.jobOverview.entries.map(({ sourceIndex, referenceIndex }) => [sourceIndex, referenceIndex]),
    [[0, 1], [1, 0]],
  );
  assert.equal(result.jobOverview.entries[0].matchMethod, 'Verified Codec + Structure');
  assert.equal(result.jobOverview.entries[1].sourceCodec, 'MPEG-4');

  const unrelated = compareTitanJobs(
    makeProfileJob('Generated MPEG4', 'Generated Template', 'MPEG-4'),
    makeProfileJob('Reference AVC', 'Reference Template', 'AVC'),
  );
  assert.equal(unrelated.jobOverview.pairedJobs, 0);
  assert.equal(unrelated.jobOverview.unmatchedSourceJobs, 1);
  assert.equal(unrelated.jobOverview.unmatchedReferenceJobs, 1);
});

test('Business: multiple same-codec Jobs use unique structure candidates or remain ambiguous', () => {
  const source = [
    makeProfileJob('Generated A', 'Template A', 'AVC', { trackCount: 1 }),
    makeProfileJob('Generated B', 'Template B', 'H264', { trackCount: 2 }),
  ];
  const reference = [
    makeProfileJob('Reference B', 'Reference Template B', 'H.264', { trackCount: 2 }),
    makeProfileJob('Reference A', 'Reference Template A', 'AVC', { trackCount: 1 }),
  ];
  const matched = compareTitanJobs(source, reference);
  assert.equal(matched.jobOverview.pairedJobs, 2);
  assert.deepEqual(
    matched.jobOverview.entries.map(({ sourceIndex, referenceIndex }) => [sourceIndex, referenceIndex]),
    [[0, 1], [1, 0]],
  );

  const ambiguous = compareTitanJobs(
    [
      makeProfileJob('Generated A', 'Template A', 'HEVC'),
      makeProfileJob('Generated B', 'Template B', 'HEVC'),
    ],
    [
      makeProfileJob('Reference A', 'Reference Template A', 'H.265'),
      makeProfileJob('Reference B', 'Reference Template B', 'HEVC'),
    ],
  );
  assert.equal(ambiguous.jobOverview.pairedJobs, 0);
  assert.equal(ambiguous.jobOverview.ambiguousJobs, 4);
  assert.ok(ambiguous.jobOverview.entries.every((entry) => entry.matchReason));
});

test('Business: Jobs without codec or meaningful technical structure remain ambiguous', () => {
  const result = compareTitanJobs(
    { Name: 'Generated Job' },
    { Name: 'Reference Job' },
  );
  assert.equal(result.jobOverview.pairedJobs, 0);
  assert.equal(result.jobOverview.ambiguousJobs, 2);
  assert.equal(result.jobOverview.comparisonCoverage, 0);
  assert.ok(result.jobOverview.entries.every((entry) => entry.matchReason));
});

test('Business: full structural comparison preserves every root-array element and its order', () => {
  const result = compareJson(
    [{ id: 'first' }, { id: 'second' }],
    [{ id: 'second' }, { id: 'first' }],
  );
  assert.equal(result.summary.totalCompared, 2);
  assert.equal(result.summary.Modified, 2);
  assert.deepEqual(result.rows.map((row) => row.path), ['$[0].id', '$[1].id']);
});

test('Business: legacy first-Job mode remains explicitly limited to the first array item', () => {
  const result = compareJson(
    selectLegacyArrayRoot([{ value: 1 }, { value: 2 }]),
    selectLegacyArrayRoot([{ value: 1 }, { value: 3 }]),
  );
  assert.equal(result.summary.totalCompared, 1);
  assert.equal(result.summary.Matched, 1);
});

test('Business: swap direction preserves full paired coverage and reverses differences', () => {
  const source = [makeJob('Encode H264', 'Profile H264', 1)];
  const reference = [makeJob('Encode H264', 'Profile H264', 2)];
  const forward = compareTitanJobs(source, reference);
  const reverse = compareTitanJobs(reference, source);
  assert.equal(forward.jobOverview.comparisonCoverage, 100);
  assert.equal(reverse.jobOverview.comparisonCoverage, 100);
  const forwardDifference = forward.rows.find((row) => row.differenceType === 'Modified');
  const reverseDifference = reverse.rows.find((row) => row.differenceType === 'Modified');
  assert.equal(forwardDifference.sourceValue, reverseDifference.referenceValue);
  assert.equal(forwardDifference.referenceValue, reverseDifference.sourceValue);
});

test('Business: ignore rules affect values but never Job coverage', () => {
  const source = [makeJob('Encode H264', 'Profile H264', 1)];
  const reference = [makeJob('Encode H264', 'Profile H264', 2)];
  const full = compareTitanJobs(source, reference);
  const ignored = compareTitanJobs(source, reference, ['$.Configuration.value']);
  assert.equal(ignored.summary.Modified, 0);
  assert.equal(ignored.rows.some((row) => row.sourcePath.endsWith('.Configuration.value')), false);
  assert.equal(ignored.ignoredValueCount, 1);
  assert.equal(full.jobOverview.comparisonCoverage, 100);
  assert.equal(ignored.jobOverview.comparisonCoverage, 100);
  assert.equal(ignored.jobOverview.pairedJobs, 1);
});

test('Business: exports every paired row and records unmatched Job coverage in CSV and JSON', () => {
  const source = [
    makeJob('Encode H264', 'Profile H264', 1),
    makeJob('Encode H265', 'Profile H265', 2),
  ];
  const result = compareTitanJobs(source, [source[0]]);
  const csv = createCsvDifferenceReport(result.rows, result.jobOverview);
  assert.match(csv, /"Source JSON Path","Reference JSON Path"/);
  assert.match(csv, /"Unprocessed: unmatched-source"/);
  assert.match(csv, /"67%"/);
  const report = createJsonDifferenceReport(result.rows, {
    mode: 'file-file',
    strategy: 'titan-job-aware',
    sourceLabel: 'source.json',
    referenceLabel: 'reference.json',
    ignoredPaths: [],
    jobOverview: result.jobOverview,
  });
  assert.equal(report.metadata.jobOverview.unmatchedSourceJobs, 1);
  assert.equal(report.rows.length, result.rows.length);
});

test('Live template: every root-array Job is exposed to self-comparison', () => {
  const catalogUrl = new URL('../../public/templates/index.json', import.meta.url);
  const catalog = JSON.parse(readFileSync(catalogUrl, 'utf8'));
  const validEntries = catalog.entries.filter((entry) => entry.validationStatus === 'valid');
  for (const filename of catalog.templates) {
    const entry = catalog.entries.find((candidate) => candidate.filename === filename);
    assert.ok(entry?.enabled);
    assert.equal(entry?.validationStatus, 'valid');
  }
  for (const filename of catalog.configuratorTemplates) {
    const entry = catalog.entries.find((candidate) => candidate.filename === filename);
    assert.ok(entry?.enabled && entry.configuratorCompatible);
  }
  for (const entry of validEntries) {
    const templateUrl = new URL(
      entry.filename.split('/').map(encodeURIComponent).join('/'),
      new URL('../../public/templates/', import.meta.url),
    );
    const value = JSON.parse(readFileSync(templateUrl, 'utf8'));
    const jobs = extractTitanJobs(value);
    const result = compareTitanJobs(value, value);
    assert.equal(result.jobOverview.totalSourceJobs, jobs.length, entry.filename);
    assert.equal(result.jobOverview.pairedJobs, jobs.length, entry.filename);
    assert.equal(result.jobOverview.comparisonCoverage, 100, entry.filename);
  }
});
