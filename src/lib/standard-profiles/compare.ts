import { compareTitanJobs } from '../comparison/job-matching';
import type { ManualJobMapping, JsonValue } from '../comparison/types';
import { asJsonValue } from './extractor';
import type { ProfileField, StandardProfileJob, TrackMappingSnapshot } from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stripFieldPath(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripFieldPath);
  if (!isRecord(value)) return value;
  const record = value;
  if (record.status === 'known') return { status: 'known', value: record.value };
  if (record.status === 'missing' || record.status === 'not-applicable') {
    return { status: record.status };
  }
  if (record.status === 'unknown') return { status: 'unknown', reason: record.reason };
  return Object.fromEntries(
    Object.entries(record)
      .filter(([key]) => !['id', 'index', 'formatIndex', 'sourcePath'].includes(key))
      .map(([key, child]) => [key, stripFieldPath(child)]),
  );
}

function readKnownText(field: StandardProfileJob['name']): string | undefined {
  return field.status === 'known' && typeof field.value === 'string' ? field.value : undefined;
}

function readKnownValue(field: ProfileField | undefined): JsonValue | undefined {
  return field?.status === 'known' ? field.value : undefined;
}

function toIdentityMapping(mapping: TrackMappingSnapshot) {
  const trackIndex = readKnownValue(mapping.trackIndex);
  const variantIndex = readKnownValue(mapping.variantIndex);
  return {
    ...(trackIndex !== undefined ? { TrackIdx: trackIndex } : {}),
    ...(variantIndex !== undefined ? { VariantIdx: variantIndex } : {}),
  };
}

function asComparableJob(job: StandardProfileJob): JsonValue {
  const name = readKnownText(job.name);
  const templateName = readKnownText(job.templateName);
  const comparableSnapshot = stripFieldPath(job);
  if (typeof comparableSnapshot !== 'object' || comparableSnapshot === null || Array.isArray(comparableSnapshot)) {
    throw new Error('Extracted Job snapshot is not a JSON object.');
  }
  const formatConfigurations = (job.formatConfigurations ?? []).map((format) => ({
    ...(readKnownValue(format.parameters.formatConfigurationType) !== undefined
      ? { Type: readKnownValue(format.parameters.formatConfigurationType) }
      : {}),
    TSMuxer: {
      Profiles: job.profiles
        .filter((profile) => profile.formatIndex === format.index)
        .map((profile) => ({
          TracksMapping: {
            VideoTrackList: profile.videoMappings.map(toIdentityMapping),
            AudioTrackList: profile.audioMappings.map(toIdentityMapping),
          },
        })),
    },
  }));
  const result = {
    ...(name ? { Name: name } : {}),
    Device: {
      Template: {
        ...(templateName ? { Name: templateName } : {}),
        Tracks: {
          VideoTracks: job.videoTracks.map((track) => ({
            Variants: track.variants.map((variant) => {
              const codec = readKnownValue(variant.parameters.codec);
              return { Encoding: codec !== undefined ? { Codec: codec } : {} };
            }),
          })),
          AudioTracks: job.audioTracks.map((track) => ({
            Variants: track.variants.map(() => ({})),
          })),
        },
        FormatConfigurations: formatConfigurations,
      },
    },
    Snapshot: comparableSnapshot,
  };
  return asJsonValue(result);
}

export function compareStandardProfileJobs(
  sourceJobs: StandardProfileJob[],
  currentJobs: StandardProfileJob[],
  manualMappings: ManualJobMapping[] = [],
) {
  return compareTitanJobs(
    sourceJobs.map(asComparableJob),
    currentJobs.map(asComparableJob),
    [],
    manualMappings,
  );
}
