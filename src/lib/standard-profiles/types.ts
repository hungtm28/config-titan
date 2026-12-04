import { z } from 'zod';
import type { JsonValue } from '../comparison/types';

const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.null(),
    z.boolean(),
    z.number(),
    z.string(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ]),
);

export const profileFieldSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('known'),
    value: jsonValueSchema,
    sourcePath: z.string().min(1),
  }).strict(),
  z.object({ status: z.literal('missing') }).strict(),
  z.object({ status: z.literal('unknown'), reason: z.string().min(1) }).strict(),
  z.object({ status: z.literal('not-applicable') }).strict(),
]);

const technicalParametersSchema = z.record(z.string(), profileFieldSchema);

const videoVariantSchema = z.object({
  id: z.string().min(1),
  index: z.number().int().nonnegative(),
  parameters: technicalParametersSchema,
}).strict();

const videoTrackSchema = z.object({
  id: z.string().min(1),
  index: z.number().int().nonnegative(),
  parameters: technicalParametersSchema,
  variants: z.array(videoVariantSchema),
}).strict();

const audioVariantSchema = z.object({
  id: z.string().min(1),
  index: z.number().int().nonnegative(),
  parameters: technicalParametersSchema,
}).strict();

const audioTrackSchema = z.object({
  id: z.string().min(1),
  index: z.number().int().nonnegative(),
  parameters: technicalParametersSchema,
  variants: z.array(audioVariantSchema),
}).strict();

const trackMappingSchema = z.object({
  trackIndex: profileFieldSchema,
  variantIndex: profileFieldSchema,
}).strict();

const muxerProfileSchema = z.object({
  id: z.string().min(1),
  formatIndex: z.number().int().nonnegative(),
  index: z.number().int().nonnegative(),
  parameters: technicalParametersSchema,
  videoMappings: z.array(trackMappingSchema),
  audioMappings: z.array(trackMappingSchema),
}).strict();

const formatConfigurationSchema = z.object({
  id: z.string().min(1),
  index: z.number().int().nonnegative(),
  parameters: technicalParametersSchema,
}).strict();

const jobSchema = z.object({
  id: z.string().min(1),
  index: z.number().int().nonnegative(),
  sourcePath: z.string().min(1),
  name: profileFieldSchema,
  templateName: profileFieldSchema,
  codecs: z.array(z.string()),
  drmEnabled: profileFieldSchema,
  videoTracks: z.array(videoTrackSchema),
  audioTracks: z.array(audioTrackSchema),
  profiles: z.array(muxerProfileSchema),
  formatConfigurations: z.array(formatConfigurationSchema).optional(),
  extractionWarnings: z.array(z.string()),
}).strict();

export const standardProfileSetSchema = z.object({
  schemaVersion: z.literal(1),
  standardId: z.string().min(1).max(120),
  standardName: z.string().min(1).max(200),
  serviceType: z.string().max(120),
  description: z.string().max(4000),
  standardVersion: z.string().min(1).max(60),
  templateSource: z.object({
    filename: z.string().min(1).max(500),
    displayName: z.string().min(1).max(200),
    contentHash: z.string().min(1).max(200),
    templateRevision: z.number().int().nonnegative(),
  }).strict(),
  jobs: z.array(jobSchema).min(1),
  approvalStatus: z.enum(['draft', 'approved']),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
}).strict();

export type ProfileField = z.infer<typeof profileFieldSchema>;
export type TechnicalParameters = Record<string, ProfileField>;
export type VideoVariantSnapshot = z.infer<typeof videoVariantSchema>;
export type VideoTrackSnapshot = z.infer<typeof videoTrackSchema>;
export type AudioVariantSnapshot = z.infer<typeof audioVariantSchema>;
export type AudioTrackSnapshot = z.infer<typeof audioTrackSchema>;
export type TrackMappingSnapshot = z.infer<typeof trackMappingSchema>;
export type MuxerProfileSnapshot = z.infer<typeof muxerProfileSchema>;
export type FormatConfigurationSnapshot = z.infer<typeof formatConfigurationSchema>;
export type StandardProfileJob = z.infer<typeof jobSchema>;
export type StandardProfileSet = z.infer<typeof standardProfileSetSchema>;

export function parseStandardProfileSet(value: unknown): StandardProfileSet {
  return standardProfileSetSchema.parse(value);
}
