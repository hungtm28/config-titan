import { appendArrayPath, appendPropertyPath } from '../comparison/json-utils';
import type { JsonValue } from '../comparison/types';
import type { TemplateCatalogEntry } from '../template-catalog';
import type {
  AudioTrackSnapshot,
  FormatConfigurationSnapshot,
  MuxerProfileSnapshot,
  ProfileField,
  StandardProfileJob,
  StandardProfileSet,
  TechnicalParameters,
  VideoTrackSnapshot,
} from './types';
import { parseStandardProfileSet } from './types';

type JsonRecord = Record<string, unknown>;

const VIDEO_VARIANT_PARAMETERS = [
  ['codec', ['Encoding', 'Codec']],
  ['bitrate', ['Encoding', 'Bitrate']],
  ['rateControlMode', ['Encoding', 'Mode']],
  ['rateControl', ['Encoding', 'RateControl']],
  ['frameType', ['Encoding', 'FrameType']],
  ['gopSize', ['Encoding', 'GopParameters', 'GopSize']],
  ['frameRate', ['FrameRateParameters', 'FrameRate']],
  ['frameRateNumerator', ['FrameRateParameters', 'Numerator']],
  ['frameRateDenominator', ['FrameRateParameters', 'Denominator']],
  ['resolution', ['FrameSizeParameters', 'Resolution']],
  ['width', ['FrameSizeParameters', 'Width']],
  ['height', ['FrameSizeParameters', 'Height']],
  ['bFrameMinimum', ['BFrameConfiguration', 'Min']],
  ['bFrameMaximum', ['BFrameConfiguration', 'Max']],
  ['bFrameHierarchical', ['BFrameConfiguration', 'EnableHierarchical']],
  ['videoQuality', ['VideoQuality', 'PremiumVideoQuality']],
] as const;

const AUDIO_BITRATE_PATHS = [
  ['AACParameters', 'BitRate'],
  ['AACParameters', 'Bitrates'],
  ['DolbyParameters', 'BitRate'],
  ['DolbyParameters', 'Bitrates'],
  ['MPEGL2Parameters', 'BitRate'],
  ['MPEGL2Parameters', 'Bitrates'],
  ['MPEGHParameters', 'BitRate'],
  ['PassthroughParameters', 'RateControl', 'MaximumBitrate'],
  ['DolbyPassthroughParameters', 'RateControl', 'MaximumBitrate'],
] as const;

const AUDIO_VARIANT_BRANCHES = [
  'AACParameters',
  'DolbyParameters',
  'MPEGL2Parameters',
  'MPEGHParameters',
  'PassthroughParameters',
  'DolbyPassthroughParameters',
  'S302MParameters',
  'S302MPassthroughParameters',
] as const;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isJsonValue(value: unknown): value is JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJsonValue);
  return isRecord(value) && Object.values(value).every(isJsonValue);
}

function cloneJsonValue(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(cloneJsonValue);
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, cloneJsonValue(child)]),
    );
  }
  return value;
}

function appendProperties(basePath: string, ...segments: string[]): string {
  return segments.reduce((path, segment) => appendPropertyPath(path, segment), basePath);
}

function getPath(source: unknown, path: readonly string[]): unknown {
  let current = source;
  for (const segment of path) {
    if (!isRecord(current) || !Object.prototype.hasOwnProperty.call(current, segment)) return undefined;
    current = current[segment];
  }
  return current;
}

function readField(source: unknown, path: readonly string[], jsonPath: string): ProfileField {
  let current = source;
  let currentPath = jsonPath;
  for (const segment of path) {
    if (!isRecord(current) || !Object.prototype.hasOwnProperty.call(current, segment)) {
      return { status: 'missing' };
    }
    current = current[segment];
    currentPath = appendPropertyPath(currentPath, segment);
  }
  if (!isJsonValue(current)) {
    return { status: 'unknown', reason: 'Source value is not a JSON value.' };
  }
  return { status: 'known', value: cloneJsonValue(current), sourcePath: currentPath };
}

function readDirectField(source: unknown, key: string, jsonPath: string): ProfileField {
  return readField(source, [key], jsonPath);
}

function readLogoEnabled(source: unknown, jsonPath: string): ProfileField {
  const logos = getPath(source, ['LogoInsertions']);
  const path = appendPropertyPath(jsonPath, 'LogoInsertions');
  if (logos === undefined) return { status: 'missing' };
  if (!Array.isArray(logos)) {
    return { status: 'unknown', reason: 'LogoInsertions is not an array.' };
  }
  const enabledValues = logos.map((logo) => isRecord(logo) ? logo.Enable : undefined);
  if (enabledValues.some((value) => typeof value !== 'boolean')) {
    return { status: 'unknown', reason: 'One or more logo entries do not have a boolean Enable value.' };
  }
  return {
    status: 'known',
    value: enabledValues.some(Boolean),
    sourcePath: path,
  };
}

function readVideoVariantParameters(variant: unknown, path: string): TechnicalParameters {
  const parameters: TechnicalParameters = {};
  parameters.variantPid = readDirectField(variant, 'VariantPid', path);
  for (const [name, fieldPath] of VIDEO_VARIANT_PARAMETERS) {
    parameters[name] = readField(variant, fieldPath, path);
  }
  parameters.baseResolution = readBaseResolution(variant, path);
  parameters.logoEnabled = readLogoEnabled(variant, path);
  parameters.cpuTuning = { status: 'missing' };
  parameters.interlaceProgressive = {
    status: 'unknown',
    reason: 'No unambiguous Progressive/Interlaced field is mapped in the supported template structure.',
  };
  return parameters;
}

function readBaseResolution(variant: unknown, path: string): ProfileField {
  const resolution = readField(variant, ['FrameSizeParameters', 'Resolution'], path);
  if (resolution.status === 'known' && resolution.value !== 'Custom') return resolution;
  const width = readField(variant, ['FrameSizeParameters', 'Width'], path);
  const height = readField(variant, ['FrameSizeParameters', 'Height'], path);
  if (
    width.status === 'known' &&
    height.status === 'known' &&
    (typeof width.value === 'number' || typeof width.value === 'string') &&
    (typeof height.value === 'number' || typeof height.value === 'string')
  ) {
    return {
      status: 'known',
      value: `${width.value}x${height.value}`,
      sourcePath: appendPropertyPath(path, 'FrameSizeParameters'),
    };
  }
  return resolution;
}

function readVideoTrackParameters(track: unknown, path: string): TechnicalParameters {
  return {
    pid: readDirectField(track, 'Pid', path),
    bitrateMode: readDirectField(track, 'BitrateMode', path),
    streamIdentifier: readDirectField(track, 'StreamIdentifier', path),
    logoEnabled: readLogoEnabled(track, path),
  };
}

function getAudioVariantParameters(variant: unknown, path: string): TechnicalParameters {
  const parameters: TechnicalParameters = {};
  const hasCodecBranch = AUDIO_VARIANT_BRANCHES.some((branch) => getPath(variant, [branch]) !== undefined);
  for (const [branch, ...tail] of AUDIO_BITRATE_PATHS) {
    const key = `${branch}.${tail.join('.')}`;
    parameters[key] = hasCodecBranch && getPath(variant, [branch]) === undefined
      ? { status: 'not-applicable' }
      : readField(variant, [branch, ...tail], path);
  }
  return parameters;
}

function getAudioVariants(track: unknown, path: string): AudioTrackSnapshot['variants'] {
  const value = getPath(track, ['Variants']);
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new Error(`Audio Variants at ${appendPropertyPath(path, 'Variants')} must be an array.`);
  }
  return value.map((variant, index) => {
    const variantPath = appendArrayPath(appendPropertyPath(path, 'Variants'), index);
    return {
      id: `audio-variant-${index}`,
      index,
      parameters: getAudioVariantParameters(variant, variantPath),
    };
  });
}

function extractMappings(value: unknown, key: string, path: string) {
  const mappingList = getPath(value, ['TracksMapping', key]);
  if (mappingList === undefined) return [];
  if (!Array.isArray(mappingList)) {
    throw new Error(`${appendProperties(path, 'TracksMapping', key)} must be an array.`);
  }
  return mappingList.map((mapping, index) => {
    const mappingPath = appendArrayPath(
      appendProperties(path, 'TracksMapping', key),
      index,
    );
    return {
      trackIndex: readDirectField(mapping, 'TrackIdx', mappingPath),
      variantIndex: readDirectField(mapping, 'VariantIdx', mappingPath),
    };
  });
}

function getMuxerProfiles(jobTemplate: unknown, jobPath: string): MuxerProfileSnapshot[] {
  const formats = getPath(jobTemplate, ['FormatConfigurations']);
  if (formats === undefined) return [];
  if (!Array.isArray(formats)) {
    throw new Error(`${appendPropertyPath(jobPath, 'FormatConfigurations')} must be an array.`);
  }
  const profiles: MuxerProfileSnapshot[] = [];
  formats.forEach((format, formatIndex) => {
    const formatPath = appendArrayPath(appendPropertyPath(jobPath, 'FormatConfigurations'), formatIndex);
    const rawProfiles = getPath(format, ['TSMuxer', 'Profiles']);
    if (rawProfiles === undefined) return;
    if (!Array.isArray(rawProfiles)) {
      throw new Error(`${appendProperties(formatPath, 'TSMuxer', 'Profiles')} must be an array.`);
    }
    rawProfiles.forEach((profile, index) => {
      const profilePath = appendArrayPath(
        appendProperties(formatPath, 'TSMuxer', 'Profiles'),
        index,
      );
      const videoMappingList = getPath(profile, ['TracksMapping', 'VideoTrackList']);
      const audioMappingList = getPath(profile, ['TracksMapping', 'AudioTrackList']);
      const videoMappings = extractMappings(profile, 'VideoTrackList', profilePath);
      const audioMappings = extractMappings(profile, 'AudioTrackList', profilePath);
      profiles.push({
        id: `format-${formatIndex}-profile-${index}`,
        formatIndex,
        index,
        parameters: {
          profileName: { status: 'missing' },
          outputType: readDirectField(format, 'Type', formatPath),
          formatConfigurationType: readDirectField(format, 'Type', formatPath),
          disabled: readDirectField(profile, 'Disabled', profilePath),
          programNumber: readDirectField(profile, 'ProgramNumber', profilePath),
          tsBitrate: readDirectField(profile, 'TSBitrate', profilePath),
          hlsLayout: readDirectField(profile, 'HLSLayout', profilePath),
          insertDvbAuPackets: readDirectField(profile, 'InsertDVBAUPackets', profilePath),
          videoMappingCount: videoMappingList === undefined
            ? { status: 'missing' }
            : {
              status: 'known',
              value: videoMappings.length,
              sourcePath: appendProperties(profilePath, 'TracksMapping', 'VideoTrackList'),
            },
          audioMappingCount: audioMappingList === undefined
            ? { status: 'missing' }
            : {
              status: 'known',
              value: audioMappings.length,
              sourcePath: appendProperties(profilePath, 'TracksMapping', 'AudioTrackList'),
            },
        },
        videoMappings,
        audioMappings,
      });
    });
  });
  return profiles;
}

function getFormatConfigurations(jobTemplate: unknown, jobPath: string): FormatConfigurationSnapshot[] {
  const formats = getPath(jobTemplate, ['FormatConfigurations']);
  if (formats === undefined) return [];
  if (!Array.isArray(formats)) {
    throw new Error(`${appendPropertyPath(jobPath, 'FormatConfigurations')} must be an array.`);
  }
  return formats.map((format, index) => {
    const formatPath = appendArrayPath(appendPropertyPath(jobPath, 'FormatConfigurations'), index);
    const rawProfiles = getPath(format, ['TSMuxer', 'Profiles']);
    if (rawProfiles !== undefined && !Array.isArray(rawProfiles)) {
      throw new Error(`${appendProperties(formatPath, 'TSMuxer', 'Profiles')} must be an array.`);
    }
    return {
      id: `format-${index}`,
      index,
      parameters: {
        formatConfigurationType: readDirectField(format, 'Type', formatPath),
        muxerProfileCount: rawProfiles === undefined
          ? { status: 'missing' }
          : {
            status: 'known',
            value: rawProfiles.length,
            sourcePath: appendProperties(formatPath, 'TSMuxer', 'Profiles'),
          },
      },
    };
  });
}

function extractVideoTracks(value: unknown, jobPath: string, warnings: string[]): VideoTrackSnapshot[] {
  const tracks = getPath(value, ['Tracks', 'VideoTracks']);
  if (tracks === undefined) {
    warnings.push('Device.Template.Tracks.VideoTracks is missing.');
    return [];
  }
  if (!Array.isArray(tracks)) {
    throw new Error(`${appendProperties(jobPath, 'Tracks', 'VideoTracks')} must be an array.`);
  }
  return tracks.map((track, index) => {
    const trackPath = appendArrayPath(appendProperties(jobPath, 'Tracks', 'VideoTracks'), index);
    const rawVariants = getPath(track, ['Variants']);
    if (rawVariants !== undefined && !Array.isArray(rawVariants)) {
      throw new Error(`${appendPropertyPath(trackPath, 'Variants')} must be an array.`);
    }
    const variants = (rawVariants ?? []).map((variant: unknown, variantIndex: number) => {
      const variantPath = appendArrayPath(appendPropertyPath(trackPath, 'Variants'), variantIndex);
      return {
        id: `video-variant-${variantIndex}`,
        index: variantIndex,
        parameters: readVideoVariantParameters(variant, variantPath),
      };
    });
    if (rawVariants === undefined) warnings.push(`${trackPath}.Variants is missing.`);
    return {
      id: `video-track-${index}`,
      index,
      parameters: readVideoTrackParameters(track, trackPath),
      variants,
    };
  });
}

function extractAudioTracks(value: unknown, jobPath: string, warnings: string[]): AudioTrackSnapshot[] {
  const tracks = getPath(value, ['Tracks', 'AudioTracks']);
  if (tracks === undefined) {
    warnings.push('Device.Template.Tracks.AudioTracks is missing.');
    return [];
  }
  if (!Array.isArray(tracks)) {
    throw new Error(`${appendProperties(jobPath, 'Tracks', 'AudioTracks')} must be an array.`);
  }
  return tracks.map((track, index) => {
    const trackPath = appendArrayPath(appendProperties(jobPath, 'Tracks', 'AudioTracks'), index);
    return {
      id: `audio-track-${index}`,
      index,
      parameters: {
        codec: readField(track, ['Encoding', 'Codec'], trackPath),
        language: readDirectField(track, 'Language', trackPath),
        pid: readDirectField(track, 'Pid', trackPath),
        streamIdentifier: readDirectField(track, 'StreamIdentifier', trackPath),
      },
      variants: getAudioVariants(track, trackPath),
    };
  });
}

function extractJob(value: unknown, index: number, rootPath: string): StandardProfileJob {
  if (!isRecord(value)) throw new Error(`Job at ${rootPath} must be a JSON object.`);
  const jobPath = rootPath;
  const deviceTemplate = getPath(value, ['Device', 'Template']);
  if (!isRecord(deviceTemplate)) {
    throw new Error(`Job at ${jobPath} does not contain a supported Device.Template object.`);
  }
  const warnings: string[] = [];
  const templatePath = appendProperties(jobPath, 'Device', 'Template');
  const videoTracks = extractVideoTracks(deviceTemplate, templatePath, warnings);
  const audioTracks = extractAudioTracks(deviceTemplate, templatePath, warnings);
  const profiles = getMuxerProfiles(deviceTemplate, templatePath);
  const formatConfigurations = getFormatConfigurations(deviceTemplate, templatePath);
  const codecs = new Set<string>();
  for (const track of videoTracks) {
    for (const variant of track.variants) {
      const codec = variant.parameters.codec;
      if (codec.status === 'known' && typeof codec.value === 'string') codecs.add(codec.value);
    }
  }
  return {
    id: `job-${index}`,
    index,
    sourcePath: rootPath,
    name: readDirectField(value, 'Name', rootPath),
    templateName: readField(deviceTemplate, ['Name'], templatePath),
    codecs: [...codecs].sort(),
    drmEnabled: {
      status: 'unknown',
      reason: 'No explicit DRM enabled flag is mapped; sensitive DRM payloads are intentionally excluded.',
    },
    videoTracks,
    audioTracks,
    profiles,
    formatConfigurations,
    extractionWarnings: warnings,
  };
}

export function extractStandardProfileJobs(value: unknown): StandardProfileJob[] {
  const rootItems = Array.isArray(value) ? value : [value];
  if (rootItems.length === 0) throw new Error('Template contains no Jobs.');
  return rootItems.map((job, index) =>
    extractJob(job, index, Array.isArray(value) ? appendArrayPath('$', index) : '$'),
  );
}

export function createStandardProfileFromTemplate(
  value: unknown,
  source: TemplateCatalogEntry,
  options: {
    standardId: string;
    standardName: string;
    serviceType: string;
    description: string;
    standardVersion?: string;
    now?: string;
  },
): StandardProfileSet {
  const now = options.now ?? new Date().toISOString();
  return parseStandardProfileSet({
    schemaVersion: 1,
    standardId: options.standardId,
    standardName: options.standardName,
    serviceType: options.serviceType,
    description: options.description,
    standardVersion: options.standardVersion ?? '1.0.0',
    templateSource: {
      filename: source.filename,
      displayName: source.displayName,
      contentHash: source.contentHash,
      templateRevision: source.templateRevision,
    },
    jobs: extractStandardProfileJobs(value),
    approvalStatus: 'draft',
    createdAt: now,
    updatedAt: now,
  });
}

export function asJsonValue(value: unknown): JsonValue {
  const serialized: unknown = JSON.parse(JSON.stringify(value));
  if (!isJsonValue(serialized)) throw new Error('Profile snapshot is not serializable JSON.');
  return serialized;
}
