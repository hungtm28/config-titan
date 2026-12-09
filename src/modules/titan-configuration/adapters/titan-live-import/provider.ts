import { randomUUID } from 'node:crypto';
import type { TitanLiveDeviceConfiguration } from '@/modules/monitoring-core/adapters/titan-live/configuration';
import type { ImportCandidate } from '../../domain/deployment';
import type { TitanImportDeploymentProvider } from '../../ports/deployment-provider';
import { TitanImportTransport } from './transport';

export class TitanLiveImportDeploymentProvider implements TitanImportDeploymentProvider {
  constructor(
    private readonly registrations: Map<string, TitanLiveDeviceConfiguration>,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async importNewJob(candidate: ImportCandidate) {
    const attemptId = randomUUID();
    const registration = this.registrations.get(candidate.deviceId);
    if (!registration) {
      return {
        outcome: 'rejected' as const,
        attemptId,
        code: 'TITAN_IMPORT_DEVICE_NOT_ALLOWED',
        message: 'The destination is not in the approved lab allowlist.',
      };
    }
    if (!Array.isArray(candidate.configuration) || candidate.configuration.length !== 1) {
      return {
        outcome: 'rejected' as const,
        attemptId,
        code: 'TITAN_IMPORT_PAYLOAD_INVALID',
        message: 'Import requires exactly one prepared Service.',
      };
    }
    const transport = new TitanImportTransport(registration, this.fetcher);
    const created = await transport.create(candidate.configuration[0]);
    if (created.status === 'rejected') {
      return {
        outcome: 'rejected' as const,
        attemptId,
        code: 'TITAN_IMPORT_VENDOR_REJECTED',
        message: 'TITAN rejected the prepared Service. No retry was attempted.',
      };
    }
    if (created.status === 'uncertain') {
      return uncertain(attemptId, 'TITAN_IMPORT_OUTCOME_UNCERTAIN', created.message);
    }
    const jobs = await transport.listJobs();
    if (!jobs) {
      return uncertain(attemptId, 'TITAN_IMPORT_JOB_LIST_READBACK_FAILED', 'POST response was received but Job list could not be reconciled.');
    }
    const nameMatches = jobs.filter((job) => job.Name === candidate.jobName);
    if (nameMatches.length !== 1) {
      return uncertain(attemptId, 'TITAN_IMPORT_DUPLICATE_JOB_NAME', 'Readback did not identify exactly one imported Job name.');
    }
    const readbackUid = nameMatches[0].UID as string;
    if (readbackUid !== candidate.jobUid) {
      return uncertain(attemptId, 'TITAN_IMPORT_UID_MISMATCH', 'Vendor did not preserve the prepared Service UID.');
    }
    const readback = await transport.readback(candidate.jobUid);
    if (!readback) {
      return uncertain(attemptId, 'TITAN_IMPORT_READBACK_FAILED', 'Creation response was received but readback could not verify the Job.');
    }
    if (readback.UID !== candidate.jobUid) {
      return uncertain(attemptId, 'TITAN_IMPORT_UID_MISMATCH', 'Readback UID does not match the prepared Service UID.');
    }
    const expected = candidate.configuration[0];
    if (!expected || typeof expected !== 'object' || Array.isArray(expected)) {
      return uncertain(attemptId, 'TITAN_IMPORT_TEMPLATE_MISMATCH', 'Prepared payload is invalid during readback verification.');
    }
    const expectedDevice = (expected as Record<string, unknown>).Device;
    if (
      !expectedDevice || typeof expectedDevice !== 'object' || Array.isArray(expectedDevice)
      || !deepEqual(readback.Device.Template, (expectedDevice as Record<string, unknown>).Template)
    ) {
      return uncertain(attemptId, 'TITAN_IMPORT_TEMPLATE_MISMATCH', 'Readback Template does not match the prepared Template.');
    }
    const state = await this.runtimeState(readback);
    if (state !== 'Stopped') {
      return uncertain(attemptId, 'TITAN_IMPORT_RUNTIME_STATE_UNEXPECTED', `Imported Job readback state is ${state}; expected Stopped.`);
    }
    return {
      outcome: 'verified' as const,
      attemptId,
      jobUid: candidate.jobUid,
      state,
      message: 'Job, Template and initial Stopped runtime state were verified by one-time readback.',
    };
  }

  private async runtimeState(service: Record<string, unknown>) {
    const state = service.State;
    if (!state || typeof state !== 'object' || Array.isArray(state)) return 'unknown';
    const values = state as Record<string, unknown>;
    return typeof values.State === 'string' ? values.State : 'unknown';
  }
}

function deepEqual(left: unknown, right: unknown) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function uncertain(attemptId: string, code: string, message: string) {
  return { outcome: 'uncertain' as const, attemptId, code, message };
}

