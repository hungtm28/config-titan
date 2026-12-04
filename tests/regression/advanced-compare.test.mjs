import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { compareJson, selectLegacyArrayRoot } = require('../../src/lib/comparison/diff-engine.ts');
const { applyIgnoreRules } = require('../../src/lib/comparison/diff-engine.ts');
const { compareTitanJobs, extractTitanJobs } = require('../../src/lib/comparison/job-matching.ts');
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
