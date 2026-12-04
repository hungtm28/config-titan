import { extractStandardProfileJobs } from './extractor';
import type {
  MuxerProfileSnapshot,
  ProfileField,
  StandardProfileJob,
  VideoTrackSnapshot,
  VideoVariantSnapshot,
} from './types';

export type AuditDisplayRow = {
  id: string;
  file: string;
  job_name: string;
  profile: string;
  variantIdx: string;
  baseRes: string;
  codec: string;
  bitrate: string;
  fps: string;
  gop: string;
  frame_type: string;
  quality: string;
  enabled_logos_variant: string;
  enabled_logos_track: string;
  output: string;
  video_track: string;
  audio: string;
  format_configuration: string;
  muxer_profile: string;
};

export const AUDIT_DISPLAY_CSV_COLUMNS: Array<{
  key: keyof AuditDisplayRow;
  header: string;
}> = [
  { key: 'file', header: 'File' },
  { key: 'job_name', header: 'Job Name' },
  { key: 'profile', header: 'Profile' },
  { key: 'variantIdx', header: 'Variant Index' },
  { key: 'baseRes', header: 'Base Resolution' },
  { key: 'codec', header: 'Codec' },
  { key: 'bitrate', header: 'Bitrate (Mbps)' },
  { key: 'fps', header: 'Frame Rate' },
  { key: 'gop', header: 'GOP' },
  { key: 'frame_type', header: 'Frame Type' },
  { key: 'quality', header: 'Quality / CPU Tuning' },
  { key: 'enabled_logos_variant', header: 'Enabled Logos (Variant)' },
  { key: 'enabled_logos_track', header: 'Enabled Logos (Track)' },
  { key: 'output', header: 'Output' },
  { key: 'video_track', header: 'Video Track' },
  { key: 'audio', header: 'Audio Overview' },
  { key: 'format_configuration', header: 'Format Configuration' },
  { key: 'muxer_profile', header: 'Muxer Profile' },
];

type JsonRecord = Record<string, unknown>;

function escapeCsv(value: string): string {
  const safeValue = /^[\t\r\n ]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safeValue.replace(/"/g, '""')}"`;
}

export function createAuditDisplayCsv(rows: AuditDisplayRow[]): string {
  const records = [
    AUDIT_DISPLAY_CSV_COLUMNS.map((column) => column.header),
    ...rows.map((row) => AUDIT_DISPLAY_CSV_COLUMNS.map((column) => String(row[column.key] ?? ''))),
  ];
  return `\uFEFF${records.map((record) => record.map(escapeCsv).join(',')).join('\r\n')}`;
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fieldValue(field: ProfileField | undefined): string {
  if (!field) return '';
  if (field.status === 'known') return String(field.value);
  if (field.status === 'unknown') return 'Unknown';
  if (field.status === 'not-applicable') return 'N/A';
  return 'N/A';
}

function knownIndex(field: ProfileField): number | undefined {
  return field.status === 'known' && typeof field.value === 'number'
    ? field.value
    : undefined;
}

function getEnabledLogos(value: unknown): string {
  if (!isRecord(value) || !Array.isArray(value.LogoInsertions)) return 'N/A';
  const logos = value.LogoInsertions.filter(
    (logo): logo is JsonRecord => isRecord(logo) && logo.Enable === true,
  );
  if (logos.length === 0) return 'N/A';
  return logos.map((logo) => {
    const fileName = typeof logo.FileName === 'string' ? logo.FileName : 'N/A';
    const top = typeof logo.Top === 'number' || typeof logo.Top === 'string' ? logo.Top : 0;
    const left = typeof logo.Left === 'number' || typeof logo.Left === 'string' ? logo.Left : 0;
    const size = typeof logo.Size === 'number' || typeof logo.Size === 'string' ? logo.Size : 0;
    return `${fileName} (${top},${left},${size})`;
  }).join(' | ');
}

function collectOutputSummary(value: unknown): string {
  const outputs: string[] = [];
  const visit = (current: unknown): void => {
    if (Array.isArray(current)) {
      current.forEach(visit);
      return;
    }
    if (!isRecord(current)) return;
    const url = typeof current.Url === 'string' ? current.Url : '';
    const networkInterface = typeof current.Interface === 'string' ? current.Interface : '';
    if (url || networkInterface) {
      outputs.push([
        networkInterface ? `Interface: ${networkInterface}` : '',
        url ? `URL: ${url}` : '',
      ].filter(Boolean).join(' · '));
      return;
    }
    Object.values(current).forEach(visit);
  };
  visit(value);
  return outputs.length > 0 ? [...new Set(outputs)].join(' | ') : 'N/A';
}

function getAudioSummary(job: StandardProfileJob): string {
  const tracks = job.audioTracks.flatMap((track) => track.variants.length === 0
    ? [`Track ${track.index + 1}: ${fieldValue(track.parameters.codec)}`]
    : track.variants.map((variant) => {
    const codec = fieldValue(track.parameters.codec);
    const language = fieldValue(track.parameters.language);
    const pid = fieldValue(track.parameters.pid);
    const bitrates = Object.entries(variant.parameters)
      .filter(([name, field]) =>
        /(?:BitRate|Bitrates)$/.test(name) && field.status === 'known',
      )
      .map(([name, field]) => `${name}: ${fieldValue(field)}`);
    return [
      `Track ${track.index + 1} / Variant ${variant.index + 1}`,
      codec !== 'N/A' ? codec : '',
      language !== 'N/A' ? `Language ${language}` : '',
      pid !== 'N/A' ? `PID ${pid}` : '',
      ...bitrates,
    ].filter(Boolean).join(', ');
  }));
  return tracks.length > 0 ? tracks.join(' | ') : 'N/A';
}

function profileMatchesVariant(
  profile: MuxerProfileSnapshot,
  trackIndex: number,
  variantIndex: number,
): boolean {
  return profile.videoMappings.some((mapping) =>
    knownIndex(mapping.trackIndex) === trackIndex &&
    knownIndex(mapping.variantIndex) === variantIndex,
  );
}

function toRow(
  job: StandardProfileJob,
  fileName: string,
  rawJob: unknown,
  track?: VideoTrackSnapshot,
  variant?: VideoVariantSnapshot,
  profile?: MuxerProfileSnapshot,
  suffix = '',
): AuditDisplayRow {
  const format = job.formatConfigurations?.find((entry) => entry.index === profile?.formatIndex);
  const jobRecord = isRecord(rawJob) ? rawJob : {};
  const template = isRecord(jobRecord.Device) && isRecord(jobRecord.Device.Template)
    ? jobRecord.Device.Template
    : {};
  const rawTracks = isRecord(template.Tracks) ? template.Tracks : {};
  const rawVideoTracks = Array.isArray(rawTracks.VideoTracks) ? rawTracks.VideoTracks : [];
  const rawTrack = track ? rawVideoTracks[track.index] : undefined;
  const rawVariants = isRecord(rawTrack) && Array.isArray(rawTrack.Variants) ? rawTrack.Variants : [];
  const rawVariant = variant ? rawVariants[variant.index] : undefined;
  const jobName = fieldValue(job.name) || fieldValue(job.templateName) || `Job ${job.index + 1}`;
  const rawOutputs = Array.isArray(jobRecord.Outputs) ? jobRecord.Outputs : [];
  const videoBitrate = fieldValue(variant?.parameters.bitrate);
  const numericBitrate = variant?.parameters.bitrate?.status === 'known' &&
    typeof variant.parameters.bitrate.value === 'number'
    ? (variant.parameters.bitrate.value / 1_000_000).toFixed(1)
    : videoBitrate;

  return {
    id: [
      job.id,
      track ? `video-${track.index}` : 'video-none',
      variant ? `variant-${variant.index}` : 'variant-none',
      profile ? `${profile.formatIndex}-${profile.index}` : 'profile-none',
      suffix,
    ].join(':'),
    file: fileName,
    job_name: jobName,
    profile: profile ? String(profile.index) : 'N/A',
    variantIdx: variant ? String(variant.index) : 'N/A',
    baseRes: fieldValue(variant?.parameters.baseResolution) || 'N/A',
    codec: fieldValue(variant?.parameters.codec) || 'N/A',
    bitrate: numericBitrate || 'N/A',
    fps: fieldValue(variant?.parameters.frameRate) || 'N/A',
    gop: fieldValue(variant?.parameters.gopSize) || 'N/A',
    frame_type: fieldValue(variant?.parameters.frameType) || 'N/A',
    quality: fieldValue(variant?.parameters.videoQuality) || 'N/A',
    enabled_logos_variant: getEnabledLogos(rawVariant),
    enabled_logos_track: getEnabledLogos(rawTrack),
    output: collectOutputSummary(rawOutputs),
    video_track: track ? `Video Track ${track.index + 1}` : 'N/A',
    audio: getAudioSummary(job),
    format_configuration: format
      ? fieldValue(format.parameters.formatConfigurationType) || `Format Configuration ${format.index + 1}`
      : 'N/A',
    muxer_profile: profile
      ? `Format ${profile.formatIndex + 1} / Muxer Profile ${profile.index + 1}`
      : 'N/A',
  };
}

export function extractAuditDisplayRows(document: unknown, fileName: string): AuditDisplayRow[] {
  const jobs = extractStandardProfileJobs(document);
  const rawJobs = Array.isArray(document) ? document : [document];
  const rows: AuditDisplayRow[] = [];

  for (const job of jobs) {
    const initialRowCount = rows.length;
    const rawJob = rawJobs[job.index];

    for (const track of job.videoTracks) {
      for (const variant of track.variants) {
        const profiles = job.profiles.filter((profile) =>
          profileMatchesVariant(profile, track.index, variant.index),
        );
        if (profiles.length === 0) {
          rows.push(toRow(job, fileName, rawJob, track, variant));
          continue;
        }
        profiles.forEach((profile, index) => {
          rows.push(toRow(job, fileName, rawJob, track, variant, profile, String(index)));
        });
      }
    }

    for (const profile of job.profiles) {
      if (profile.videoMappings.length === 0) {
        rows.push(toRow(job, fileName, rawJob, undefined, undefined, profile));
      }
      profile.videoMappings.forEach((mapping, mappingIndex) => {
        const trackIndex = knownIndex(mapping.trackIndex);
        const variantIndex = knownIndex(mapping.variantIndex);
        if (
          trackIndex === undefined ||
          variantIndex === undefined ||
          job.videoTracks[trackIndex]?.variants[variantIndex] === undefined
        ) {
          rows.push(toRow(
            job,
            fileName,
            rawJob,
            undefined,
            undefined,
            profile,
            `unresolved-mapping-${mappingIndex}`,
          ));
        }
      });
    }

    for (const format of job.formatConfigurations ?? []) {
      if (!job.profiles.some((profile) => profile.formatIndex === format.index)) {
        rows.push({
          ...toRow(job, fileName, rawJob),
          id: `${job.id}:format-${format.index}`,
          format_configuration: fieldValue(format.parameters.formatConfigurationType) ||
            `Format Configuration ${format.index + 1}`,
        });
      }
    }

    if (rows.length === initialRowCount) {
      rows.push(toRow(job, fileName, rawJob));
    }
  }

  return rows;
}
