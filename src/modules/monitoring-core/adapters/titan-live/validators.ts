import { z } from 'zod';

const systemStateSchema = z.object({
  Status: z.enum(['active', 'inactive', 'failed', 'updating', 'idle', 'unknown']),
  Messages: z.array(z.string()).optional(),
});

export const titanVersionSchema = z.object({
  name: z.string().min(1),
  uuid: z.string().min(1),
  version: z.string().min(1),
  date: z.string().optional(),
  custom_name: z.string().optional(),
});

export const titanCpuSchema = z.object({
  CPUType: z.string().optional(),
  NbCore: z.number().int().nonnegative().optional(),
  CPUFrequency: z.number().finite().nonnegative().optional(),
  CPULoad: z.number().finite().min(0).max(100).optional(),
  Virtualization: z.string().optional(),
  CompatibleCPU: z.boolean().optional(),
});

export const titanMemorySchema = z.object({
  MemorySize: z.number().finite().nonnegative().optional(),
  MemoryUsage: z.number().finite().nonnegative().optional(),
});

export const titanSystemStatusSchema = z.record(systemStateSchema);

const serviceStateSchema = z.object({
  State: z.enum(['Stopped', 'Encoding', 'Starting', 'Invalid', 'Pending']).optional(),
  ActiveInputIndex: z.array(z.number().int()).optional(),
  MainInputStatus: z.array(z.number().int()).optional(),
  ActiveOutputIndexes: z.array(z.number().int()).optional(),
  MainOutputStatus: z.array(z.array(z.number().int())).optional(),
  Streaming: z.boolean().optional(),
});

export const titanServicesSchema = z.array(z.object({
  UID: z.string().min(1),
  Name: z.string().nullable().optional(),
}).passthrough());

export const titanServiceStatesSchema = z.array(z.object({
  UID: z.string().min(1),
  ServiceState: serviceStateSchema,
}));

export const titanServiceMonitoringSchema = z.array(z.object({
  UID: z.string().min(1),
  Name: z.string().nullable().optional(),
  Monitoring: z.enum(['Offline', 'Stopping', 'Online', 'Starting', 'Down', 'Pending', 'Critical', 'Warning', 'Error']),
}));

export const titanAlarmCountSchema = z.number().int().nonnegative();

export const titanAlarmsSchema = z.array(z.object({
  UID: z.string().optional(),
  Type: z.enum(['log', 'transitory']),
  Dates: z.object({
    Start: z.string(),
    End: z.string().optional(),
  }),
  Level: z.string().optional(),
  Name: z.string().min(1),
  Description: z.string(),
  IdentifierInformations: z.object({ ServiceUID: z.string().optional() }).optional(),
}));
