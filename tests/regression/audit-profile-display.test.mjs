import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {
  createAuditDisplayCsv,
  extractAuditDisplayRows,
} = require('../../src/lib/standard-profiles/audit-display.ts');

function makeVariant(codec, bitrate, gopSize, logo = false) {
  return {
    Encoding: {
      Codec: codec,
      Bitrate: bitrate,
      GopParameters: { GopSize: gopSize },
      FrameType: 'Progressive',
    },
    FrameRateParameters: { FrameRate: 25 },
    FrameSizeParameters: { Resolution: 'Custom', Width: 1920, Height: 1080 },
    VideoQuality: { PremiumVideoQuality: 'Standard' },
    LogoInsertions: logo
      ? [{ Enable: true, FileName: 'logo.png', Top: 10, Left: 20, Size: 30 }]
      : [],
  };
}

function makeProfile(trackIndex, variantIndex) {
  return {
    TracksMapping: {
      VideoTrackList: [{ TrackIdx: trackIndex, VariantIdx: variantIndex }],
      AudioTrackList: [{ TrackIdx: 0, VariantIdx: 0 }],
    },
  };
}

function makeJob(name, videoTracks, formats, outputs = []) {
  return {
    Name: name,
    Device: {
      Template: {
        Name: `${name} template`,
        Tracks: {
          VideoTracks: videoTracks,
          AudioTracks: [{
            Encoding: { Codec: 'MPEG AAC' },
            Language: 'eng',
            Pid: 100,
            Variants: [{ AACParameters: { BitRate: 128 } }],
          }],
        },
        FormatConfigurations: formats,
      },
    },
    Outputs: outputs,
  };
}

test('Business: Audit Profile summarizes every Job, video track, variant, format and muxer profile', () => {
  const document = [
    makeJob(
      'Generated HEVC',
      [
        {
          LogoInsertions: [{ Enable: true, FileName: 'track-logo.png', Top: 5, Left: 6, Size: 7 }],
          Variants: [
            makeVariant('HEVC', 4_000_000, 30, true),
            makeVariant('MPEG-4', 2_000_000, 15),
          ],
        },
        { Variants: [makeVariant('HEVC', 1_000_000, 10)] },
      ],
      [
        {
          Type: 'Multi TS',
          TSMuxer: {
            Profiles: [
              makeProfile(0, 0),
              makeProfile(0, 1),
            ],
          },
        },
        {
          Type: 'Multi TS',
          TSMuxer: {
            Profiles: [
              makeProfile(1, 0),
              { TracksMapping: { VideoTrackList: [], AudioTrackList: [] } },
            ],
          },
        },
      ],
      [[{ Outputs: [{ Url: 'output-a', Interface: 'if-a' }] }]],
    ),
    makeJob(
      'Generated MPEG4',
      [{ Variants: [makeVariant('MPEG-4', 900_000, 12)] }],
      [],
    ),
  ];

  const rows = extractAuditDisplayRows(document, 'synthetic.json');
  assert.equal(rows.length, 5);
  assert.deepEqual([...new Set(rows.map((row) => row.job_name))], ['Generated HEVC', 'Generated MPEG4']);
  assert.equal(rows.filter((row) => row.profile !== 'N/A').length, 4);
  assert.equal(rows.some((row) => row.codec === 'MPEG-4'), true);
  assert.equal(rows.some((row) => row.bitrate === '4.0'), true);
  assert.equal(rows.some((row) => row.baseRes === '1920x1080'), true);
  assert.equal(rows.some((row) => row.enabled_logos_variant.includes('logo.png')), true);
  assert.equal(rows.some((row) => row.enabled_logos_track.includes('track-logo.png')), true);
  assert.equal(rows.some((row) => row.audio.includes('MPEG AAC') && row.audio.includes('BitRate: 128')), true);
  assert.equal(rows.some((row) => row.output.includes('output-a') && row.output.includes('if-a')), true);
  assert.equal(rows.some((row) => row.format_configuration === 'Multi TS'), true);
});

test('Business: Audit Profile supports a root object and preserves legacy CSV columns', () => {
  const document = makeJob(
    'Root object Job',
    [{ Variants: [makeVariant('HEVC', 1_000_000, 10)] }],
    [{
      Type: 'Multi TS',
      TSMuxer: { Profiles: [makeProfile(0, 0)] },
    }],
  );
  const rows = extractAuditDisplayRows(document, 'object.json');
  const csv = createAuditDisplayCsv(rows);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].job_name, 'Root object Job');
  assert.match(
    csv,
    /"File","Job Name","Profile","Variant Index","Base Resolution","Codec","Bitrate \(Mbps\)","Frame Rate","GOP","Frame Type","Quality \/ CPU Tuning","Enabled Logos \(Variant\)","Enabled Logos \(Track\)","Output","Video Track"/,
  );
  assert.match(csv, /Root object Job/);

  rows[0].job_name = '=1+1';
  assert.match(createAuditDisplayCsv(rows), /"'=1\+1"/);
});
