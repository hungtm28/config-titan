import type { DeviceInventoryEntry } from '@/modules/device-inventory/domain/models';
import { z } from 'zod';
import type { TitanLiveDeviceConfiguration } from '@/modules/monitoring-core/adapters/titan-live/configuration';
import type { ImportCandidate } from '../../domain/deployment';
import type { TitanImportPreflightProvider } from '../../ports/preflight-provider';
import { TITAN_CONFIGURATION_PATHS } from '../../domain/read-contract';
import {
  titanConfigurationVersionSchema,
  titanServiceListSchema,
} from '../titan-live-read/schemas';
import { TitanConfigurationReadTransport } from '../titan-live-read/transport';
import { TitanImportValidationTransport } from './transport';

export class TitanLivePreflightProvider implements TitanImportPreflightProvider {
  readonly mode = 'real-read-only' as const;

  constructor(
    private readonly registrations: Map<string, TitanLiveDeviceConfiguration>,
    private readonly supportedVersions: ReadonlySet<string>,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async preflight(device: DeviceInventoryEntry, candidate: ImportCandidate) {
    const registration = this.registrations.get(device.id);
    if (
      !registration
      || device.productFamily !== 'TITAN Live'
      || !device.managementAddress
      || new URL(registration.baseUrl).hostname !== device.managementAddress
    ) {
      return {
        valid: false as const,
        mode: this.mode,
        code: 'TITAN_PREFLIGHT_DEVICE_MISMATCH',
        message: 'Destination identity does not match the approved device registration.',
      };
    }
    const readTransport = new TitanConfigurationReadTransport(registration, this.fetcher);
    const version = await readTransport.get(
      TITAN_CONFIGURATION_PATHS.version,
      titanConfigurationVersionSchema,
    );
    if (
      !this.supportedVersions.has(version.version)
      || (device.softwareVersion && device.softwareVersion !== version.version)
    ) {
      return {
        valid: false as const,
        mode: this.mode,
        code: 'TITAN_PREFLIGHT_VERSION_UNSUPPORTED',
        message: `TITAN software version ${version.version} is not approved for this destination.`,
      };
    }
    const existingJobs = await readTransport.get(
      TITAN_CONFIGURATION_PATHS.jobs,
      titanServiceListSchema,
    );
    if (existingJobs.some((job) => job.UID === candidate.jobUid)) {
      return {
        valid: false as const,
        mode: this.mode,
        code: 'TITAN_PREFLIGHT_JOB_UID_COLLISION',
        message: 'The prepared Service UID already exists at the destination.',
      };
    }
    const duplicateNames = existingJobs
      .filter((job) => job.Name === candidate.jobName)
      .map((job) => job.Name ?? job.UID);
    if (duplicateNames.length > 0) {
      return {
        valid: false as const,
        mode: this.mode,
        code: 'TITAN_PREFLIGHT_JOB_NAME_COLLISION',
        message: `The Job name "${candidate.jobName}" already exists at the destination.`,
      };
    }
    const templateUid = this.templateUid(candidate.configuration);
    if (!templateUid) {
      return {
        valid: false as const,
        mode: this.mode,
        code: 'TITAN_PREFLIGHT_TEMPLATE_UID_MISSING',
        message: 'The prepared candidate has no Device.Template.UID.',
      };
    }
    const template = await this.optionalTemplate(readTransport, templateUid);
    if (template) {
      return {
        valid: false as const,
        mode: this.mode,
        code: 'TITAN_PREFLIGHT_TEMPLATE_UID_COLLISION',
        message: 'The prepared Template UID already exists and may be shared by destination Jobs.',
      };
    }
    if (!Array.isArray(candidate.configuration) || candidate.configuration.length !== 1) {
      return {
        valid: false as const,
        mode: this.mode,
        code: 'TITAN_PREFLIGHT_CONFIGURATION_INVALID',
        message: 'The prepared import must contain exactly one Service.',
      };
    }
    const service = candidate.configuration[0];
    if (!service || typeof service !== 'object' || Array.isArray(service)) {
      return {
        valid: false as const,
        mode: this.mode,
        code: 'TITAN_PREFLIGHT_CONFIGURATION_INVALID',
        message: 'The prepared Service payload is invalid.',
      };
    }
    const validator = new TitanImportValidationTransport(registration, version.version, this.fetcher);
    const vendor = await validator.validate(service as Record<string, unknown>);
    if (!vendor.valid) {
      return {
        valid: false as const,
        mode: this.mode,
        code: 'TITAN_PREFLIGHT_VENDOR_REJECTED',
        message: 'TITAN rejected the prepared Service during validation-only preflight.',
        vendorErrors: vendor.errors,
      };
    }
    return {
      valid: true as const,
      mode: this.mode,
      candidateHash: candidate.configurationHash,
      existingJobNames: duplicateNames,
      vendorValidated: true,
    };
  }

  private templateUid(configuration: ImportCandidate['configuration']) {
    if (!Array.isArray(configuration) || configuration.length !== 1) return null;
    const service = configuration[0];
    if (!service || typeof service !== 'object' || Array.isArray(service)) return null;
    const device = (service as Record<string, unknown>).Device;
    if (!device || typeof device !== 'object' || Array.isArray(device)) return null;
    const template = (device as Record<string, unknown>).Template;
    if (!template || typeof template !== 'object' || Array.isArray(template)) return null;
    const uid = (template as Record<string, unknown>).UID;
    return typeof uid === 'string' && uid.trim() ? uid : null;
  }

  private async optionalTemplate(
    transport: TitanConfigurationReadTransport,
    uid: string,
  ) {
    try {
      return await transport.get(
        `/api/v1/servicesmngt/templates/${encodeURIComponent(uid)}`,
        z.record(z.unknown()),
      );
    } catch (error) {
      if (
        error instanceof Error
        && error.message === 'TITAN_READ_ENDPOINT_UNSUPPORTED'
      ) {
        return null;
      }
      throw error;
    }
  }
}

