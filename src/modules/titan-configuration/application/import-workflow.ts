import type { JsonValue } from '@/lib/comparison/types';
import type { DeviceSite } from '@/modules/device-inventory/domain/models';

export type GeneratedImportCandidate = {
  json: string;
  formSignature: string;
  targetDeviceId: string;
  jobName: string;
  jobUid: string;
  templateName: string;
  templateUid: string;
  site: DeviceSite;
};

function freshUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createGeneratedImportCandidate(
  json: string,
  formSignature: string,
  targetDeviceId: string,
): GeneratedImportCandidate {
  const parsed = JSON.parse(json) as JsonValue;
  const prepared = JSON.parse(JSON.stringify(parsed)) as JsonValue;
  const job = Array.isArray(prepared) && prepared.length === 1 ? prepared[0] : null;
  if (!job || typeof job !== 'object' || Array.isArray(job)) {
    throw new Error('Generated configuration must contain exactly one Job for Import New Job.');
  }
  const record = job as Record<string, JsonValue>;
  const jobName = typeof record.Name === 'string' ? record.Name : '';
  const deviceRecord = record.Device;
  const template = deviceRecord
    && typeof deviceRecord === 'object'
    && !Array.isArray(deviceRecord)
    && deviceRecord.Template
    && typeof deviceRecord.Template === 'object'
    && !Array.isArray(deviceRecord.Template)
      ? deviceRecord.Template as Record<string, JsonValue>
      : null;
  if (!jobName || !template) {
    throw new Error('Generated Job identity is incomplete; Job Name and Device.Template are required.');
  }
  const jobUid = freshUuid();
  const templateUid = freshUuid();
  record.UID = jobUid;
  delete record.Uid;
  delete record.uid;
  template.UID = templateUid;
  const values = JSON.parse(formSignature) as {
    template?: string;
    site?: string;
  };
  return {
    json: JSON.stringify(prepared, null, 2),
    formSignature,
    targetDeviceId,
    jobName,
    jobUid,
    templateUid,
    templateName: values.template ?? '',
    site: values.site === 'HCM' ? 'HCM' : 'HN',
  };
}

export function isImportCandidateCurrent(
  candidate: GeneratedImportCandidate | null,
  formSignature: string,
  targetDeviceId: string,
) {
  return Boolean(
    candidate
    && candidate.formSignature === formSignature
    && candidate.targetDeviceId === targetDeviceId,
  );
}

