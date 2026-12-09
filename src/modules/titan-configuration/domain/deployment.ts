import type { JsonValue } from '@/lib/comparison/types';
import type { DeviceSite } from '@/modules/device-inventory/domain/models';

export type TitanConfigurationDeviceDto = {
  id: string;
  displayName: string;
  site: DeviceSite;
};

export type ImportValidationCode =
  | 'DEVICE_NOT_ALLOWED'
  | 'DEVICE_SITE_MISMATCH'
  | 'EXISTING_JOB'
  | 'INCOMPATIBLE_SCHEMA'
  | 'INVALID_JOB_IDENTITY'
  | 'MISSING_CONFIGURATION'
  | 'SHARED_TEMPLATE_CONFLICT'
  | 'UNAUTHORIZED';

export type ImportValidationIssue = {
  code: ImportValidationCode;
  message: string;
};

export type ImportCandidate = {
  deviceId: string;
  deviceSite: DeviceSite;
  configuration: JsonValue;
  configurationHash: string;
  templateName: string;
  configurationSite: DeviceSite;
  jobUid: string;
  jobName: string;
  templateUid: string;
};

export type ImportValidationResult =
  | { valid: true; candidate: ImportCandidate; issues: [] }
  | { valid: false; issues: ImportValidationIssue[] };

export type DeploymentApproval = {
  id: string;
  deviceId: string;
  configurationHash: string;
  jobUid: string;
  expiresAt: number;
};

export type DeploymentAuditEvent = {
  id: string;
  actor: 'admin';
  action: 'import-new-job';
  mode: 'mock' | 'real-lab';
  deviceId: string;
  site: DeviceSite;
  configurationHash: string;
  jobUid: string;
  outcome: 'rejected' | 'simulated' | 'verified' | 'uncertain';
  code: string;
  timestamp: string;
};

