import type { DeviceInventoryEntry } from '@/modules/device-inventory/domain/models';
import type { ImportCandidate } from '../domain/deployment';

export type VendorValidationError = {
  code: string;
  message: string;
  path?: string;
};

export type ImportPreflightResult =
  | {
      valid: true;
      mode: 'synthetic' | 'real-read-only';
      candidateHash: string;
      existingJobNames: string[];
      vendorValidated: boolean;
    }
  | {
      valid: false;
      mode: 'synthetic' | 'real-read-only';
      code: string;
      message: string;
      vendorErrors?: VendorValidationError[];
    };

export interface TitanImportPreflightProvider {
  readonly mode: 'synthetic' | 'real-read-only';
  preflight(
    device: DeviceInventoryEntry,
    candidate: ImportCandidate,
  ): Promise<ImportPreflightResult>;
}

