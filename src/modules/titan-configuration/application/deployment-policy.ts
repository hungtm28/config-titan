import { createHash } from 'node:crypto';
import type { DeviceInventoryEntry, DeviceSite } from '@/modules/device-inventory/domain/models';
import type { JsonValue } from '@/lib/comparison/types';
import type {
  ImportValidationIssue,
  ImportValidationResult,
} from '../domain/deployment';

export type ImportCandidateInput = {
  deviceId: string;
  configuration: JsonValue;
  configurationSite: DeviceSite;
  templateName: string;
};

function jobsFromConfiguration(configuration: JsonValue): JsonValue[] | null {
  if (Array.isArray(configuration)) return configuration;
  if (configuration && typeof configuration === 'object' && !Array.isArray(configuration)) {
    return [configuration];
  }
  return null;
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function configurationFingerprint(configuration: JsonValue) {
  return createHash('sha256').update(JSON.stringify(configuration)).digest('hex');
}

export function validateImportCandidate(
  input: ImportCandidateInput,
  inventory: readonly DeviceInventoryEntry[],
  existingJobUids: ReadonlySet<string>,
  existingTemplateUids: ReadonlySet<string> = new Set(),
): ImportValidationResult {
  const issues: ImportValidationIssue[] = [];
  const device = inventory.find((item) => item.id === input.deviceId);
  if (
    !device
    || device.productFamily !== 'TITAN Live'
    || !device.capabilities.includes('jobs')
  ) {
    issues.push({
      code: 'DEVICE_NOT_ALLOWED',
      message: 'The selected device is not an eligible TITAN Live Job target.',
    });
  }
  if (device && device.site !== input.configurationSite) {
    issues.push({
      code: 'DEVICE_SITE_MISMATCH',
      message: `Configuration site ${input.configurationSite} does not match ${device.site} target.`,
    });
  }
  const jobs = jobsFromConfiguration(input.configuration);
  if (!jobs || jobs.length !== 1) {
    issues.push({
      code: 'INCOMPATIBLE_SCHEMA',
      message: 'Import New Job requires exactly one Job configuration in the generated JSON.',
    });
  }
  const job = jobs?.[0];
  if (!job || typeof job !== 'object' || Array.isArray(job)) {
    issues.push({
      code: 'MISSING_CONFIGURATION',
      message: 'The generated configuration does not contain a valid Job object.',
    });
  } else {
    const record = job as Record<string, JsonValue>;
    const jobUid = stringValue(record.UID) ?? stringValue(record.Uid) ?? stringValue(record.uid);
    const jobName = stringValue(record.Name);
    const deviceRecord = record.Device;
    const rawTemplate = deviceRecord
      && typeof deviceRecord === 'object'
      && !Array.isArray(deviceRecord)
      && deviceRecord.Template
      && typeof deviceRecord.Template === 'object'
      && !Array.isArray(deviceRecord.Template)
        ? deviceRecord.Template as Record<string, JsonValue>
        : null;
    const templateUid = rawTemplate ? stringValue(rawTemplate.UID) : null;
    const templateName =
      deviceRecord && typeof deviceRecord === 'object' && !Array.isArray(deviceRecord)
      && deviceRecord.Template
      && typeof deviceRecord.Template === 'object'
      && !Array.isArray(deviceRecord.Template)
        ? stringValue((deviceRecord.Template as Record<string, JsonValue>).Name)
        : null;
    if (!jobUid || !jobName) {
      issues.push({
        code: 'INVALID_JOB_IDENTITY',
        message: 'The generated Job must contain a stable UID and a Job name.',
      });
    } else {
      if (existingJobUids.has(jobUid)) {
        issues.push({
          code: 'EXISTING_JOB',
          message: 'A Job with this UID already exists. Import is create-only and cannot overwrite it.',
        });
      }
      if (!templateUid) {
        issues.push({
          code: 'SHARED_TEMPLATE_CONFLICT',
          message: 'The prepared Job must contain a fresh Device.Template.UID.',
        });
      } else if (existingTemplateUids.has(templateUid)) {
        issues.push({
          code: 'SHARED_TEMPLATE_CONFLICT',
          message: 'A Template with this UID already exists. Import New Job cannot modify a shared Template.',
        });
      }
      const sharedTemplateUid = rawTemplate
        ? stringValue(rawTemplate.SharedUID)
          ?? stringValue(rawTemplate.SharedTemplateUID)
          ?? (rawTemplate.Shared === true ? 'present' : null)
        : null;
      if (!templateName && !rawTemplate) {
        issues.push({
          code: 'SHARED_TEMPLATE_CONFLICT',
          message: 'The generated Job does not identify a valid device Template. Shared Template safety cannot be verified.',
        });
      }
      if (sharedTemplateUid) {
        issues.push({
          code: 'SHARED_TEMPLATE_CONFLICT',
          message: 'The generated configuration targets a shared Template. Import New Job will not modify shared Templates.',
        });
      }
    }
    if (issues.length === 0 && device && jobUid && jobName && templateUid) {
      return {
        valid: true,
        candidate: {
          deviceId: device.id,
          deviceSite: device.site,
          configuration: input.configuration,
          configurationHash: configurationFingerprint(input.configuration),
          templateName: input.templateName,
          configurationSite: input.configurationSite,
          jobUid,
          templateUid,
          jobName,
        },
        issues: [],
      };
    }
  }
  return { valid: false, issues };
}

