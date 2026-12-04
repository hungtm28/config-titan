import type { AuditReport, AuditRow } from './types';
import type { StandardProfileJob } from '../standard-profiles/types';

function displayField(field: AuditRow['actual']): string {
  if (field.status === 'known') {
    return typeof field.value === 'string' ? field.value : JSON.stringify(field.value);
  }
  if (field.status === 'unknown') return `Unknown: ${field.reason}`;
  return field.status;
}

function csvCell(value: unknown): string {
  let text = value === undefined || value === null ? '' : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function csv(rows: Array<Array<unknown>>): string {
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
}

export function exportAuditReportCsv(report: AuditReport): string {
  return csv([
    ['Mode', report.mode],
    ['Reference', report.reference?.label ?? 'None'],
    ['Reference filename', report.reference?.filename ?? ''],
    ['Content hash', report.reference?.contentHash ?? ''],
    ['Template revision', report.reference?.templateRevision ?? ''],
    ['Drift status', report.reference?.driftStatus ?? ''],
    [],
    ['Job Coverage', report.coverage.jobs.percentage],
    ['Job Coverage Matched', report.coverage.jobs.matched],
    ['Job Coverage Actual', report.coverage.jobs.actual],
    ['Job Coverage Reference', report.coverage.jobs.expected],
    ['Profile Coverage', report.coverage.profiles.percentage],
    ['Profile Coverage Matched', report.coverage.profiles.matched],
    ['Profile Coverage Actual', report.coverage.profiles.actual],
    ['Profile Coverage Reference', report.coverage.profiles.expected],
    ['Parameter Coverage', report.coverage.parameters.percentage],
    ['Parameter Coverage Evaluated', report.coverage.parameters.matched],
    ['Parameter Coverage Actual', report.coverage.parameters.actual],
    ['Parameter Coverage Reference', report.coverage.parameters.expected],
    [],
    ['Job Name', 'Reference Job Name', 'Track', 'Variant', 'Profile', 'Category', 'Parameter', 'Expected Value', 'Actual Value', 'Status', 'Detail'],
    ...report.rows.map((row) => [
      row.jobName,
      row.referenceJobName ?? '',
      row.track,
      row.variant,
      row.profile,
      row.category,
      row.parameter,
      displayField(row.expected),
      displayField(row.actual),
      row.status,
      row.detail ?? '',
    ]),
  ]);
}

export function exportMismatchCsv(report: AuditReport): string {
  return csv([
    ['Reference', report.reference?.label ?? 'None'],
    ['Reference filename', report.reference?.filename ?? ''],
    ['Content hash', report.reference?.contentHash ?? ''],
    ['Template revision', report.reference?.templateRevision ?? ''],
    ['Drift status', report.reference?.driftStatus ?? ''],
    ['Job Coverage', report.coverage.jobs.percentage],
    ['Profile Coverage', report.coverage.profiles.percentage],
    ['Parameter Coverage', report.coverage.parameters.percentage],
    [],
    ['Job Name', 'Reference Job Name', 'Track', 'Variant', 'Profile', 'Category', 'Parameter', 'Expected Value', 'Actual Value', 'Status'],
    ...report.rows
      .filter((row) => row.status !== 'PASS' && row.status !== 'INSPECTED' && row.status !== 'NOT APPLICABLE')
      .map((row) => [
        row.jobName,
        row.referenceJobName ?? '',
        row.track,
        row.variant,
        row.profile,
        row.category,
        row.parameter,
        displayField(row.expected),
        displayField(row.actual),
        row.status,
      ]),
  ]);
}

export function exportFullProfileCsv(jobs: StandardProfileJob[]): string {
  const output: Array<Array<unknown>> = [
    ['Job Name', 'Job Index', 'Track Type', 'Track', 'Variant', 'Profile', 'Parameter', 'Value', 'Status'],
  ];
  for (const job of jobs) {
    const jobName = job.name.status === 'known' ? String(job.name.value) : `Job ${job.index + 1}`;
    const append = (
      trackType: string,
      track: string,
      variant: string,
      profile: string,
      parameters: Record<string, AuditRow['actual']>,
    ) => {
      for (const [parameter, field] of Object.entries(parameters)) {
        output.push([
          jobName,
          job.index,
          trackType,
          track,
          variant,
          profile,
          parameter,
          displayField(field),
          field.status,
        ]);
      }
    };
    for (const track of job.videoTracks) {
      const trackName = `Video Track ${track.index + 1}`;
      append('Video', trackName, '', '', track.parameters);
      for (const variant of track.variants) {
        append('Video', trackName, `Variant ${variant.index + 1}`, '', variant.parameters);
      }
    }
    for (const track of job.audioTracks) {
      const trackName = `Audio Track ${track.index + 1}`;
      append('Audio', trackName, '', '', track.parameters);
      for (const variant of track.variants) {
        append('Audio', trackName, `Variant ${variant.index + 1}`, '', variant.parameters);
      }
    }
    for (const configuration of job.formatConfigurations ?? []) {
      append('Output', '', '', `Format Configuration ${configuration.index + 1}`, configuration.parameters);
    }
    for (const profile of job.profiles) {
      append('Output', '', '', `Format ${profile.formatIndex + 1} / Profile ${profile.index + 1}`, profile.parameters);
      for (const [kind, mappings] of [
        ['Video Mapping', profile.videoMappings],
        ['Audio Mapping', profile.audioMappings],
      ] as const) {
        mappings.forEach((mapping, index) => {
          append(kind, `${kind} ${index + 1}`, '', `Format ${profile.formatIndex + 1} / Profile ${profile.index + 1}`, {
            TrackIdx: mapping.trackIndex,
            VariantIdx: mapping.variantIndex,
          });
        });
      }
    }
  }
  return csv(output);
}

export function exportLegacyAuditCsv(
  fileName: string,
  jobs: StandardProfileJob[],
): string {
  const output: Array<Array<unknown>> = [[
    'File',
    'Job Name',
    'Profile',
    'Variant Index',
    'Base Resolution',
    'Codec',
    'Bitrate',
    'Frame Rate',
    'GOP',
    'Frame Type',
    'Quality / CPU Tuning',
    'Enabled Logos (Variant)',
    'Enabled Logos (Track)',
    'Output',
  ]];
  for (const job of jobs) {
    const jobName = job.name.status === 'known'
      ? String(job.name.value)
      : `Job ${job.index + 1}`;
    for (const track of job.videoTracks) {
      for (const variant of track.variants) {
        const mappedProfiles = job.profiles.flatMap((profile) =>
          profile.videoMappings.some((mapping) =>
            mapping.trackIndex.status === 'known' &&
            mapping.variantIndex.status === 'known' &&
            mapping.trackIndex.value === track.index &&
            mapping.variantIndex.value === variant.index)
            ? [profile]
            : []);
        const profiles = mappedProfiles.length > 0 ? mappedProfiles : [undefined];
        for (const profile of profiles) {
          output.push([
            fileName,
            jobName,
            profile ? `Format ${profile.formatIndex + 1} / Profile ${profile.index + 1}` : '',
            variant.index,
            displayField(variant.parameters.baseResolution ?? { status: 'missing' }),
            displayField(variant.parameters.codec ?? { status: 'missing' }),
            displayField(variant.parameters.bitrate ?? { status: 'missing' }),
            displayField(variant.parameters.frameRate ?? { status: 'missing' }),
            displayField(variant.parameters.gopSize ?? { status: 'missing' }),
            displayField(variant.parameters.frameType ?? { status: 'missing' }),
            displayField(variant.parameters.videoQuality ?? { status: 'missing' }),
            displayField(variant.parameters.logoEnabled ?? { status: 'missing' }),
            displayField(track.parameters.logoEnabled ?? { status: 'missing' }),
            profile ? displayField(profile.parameters.outputType ?? { status: 'missing' }) : '',
          ]);
        }
      }
    }
  }
  return csv(output);
}

export function exportAuditReportJson(report: AuditReport): string {
  return JSON.stringify(report, null, 2);
}
