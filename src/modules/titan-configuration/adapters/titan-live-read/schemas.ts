import { z } from 'zod';

export const titanConfigurationVersionSchema = z.object({
  name: z.string().min(1),
  uuid: z.string().min(1),
  version: z.string().min(1),
}).passthrough();

const serviceSummarySchema = z.object({
  UID: z.string().min(1),
  Name: z.string().nullable().optional(),
}).passthrough();

export const titanServiceListSchema = z.array(serviceSummarySchema);

export const titanServiceStateListSchema = z.array(z.object({
  UID: z.string().min(1),
  ServiceState: z.object({
    State: z.enum(['Stopped', 'Encoding', 'Starting', 'Invalid', 'Pending']).optional(),
  }).passthrough(),
}).passthrough());

const jsonRecordSchema: z.ZodType<Record<string, unknown>> = z.record(
  z.lazy(() => jsonValueSchema),
);

const jsonValueSchema: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.string(),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    jsonRecordSchema,
  ]),
);

export const titanCompleteServiceSchema = z.object({
  UID: z.string().min(1),
  Name: z.string().nullable().optional(),
  Device: z.object({
    Template: jsonRecordSchema.refine(
      (value) => Object.keys(value).length > 0,
      'Device.Template is empty',
    ),
  }).passthrough(),
  State: z.record(z.unknown()).optional(),
}).passthrough();

export type TitanCompleteService = z.infer<typeof titanCompleteServiceSchema>;

