import type { TitanLiveDeviceConfiguration } from '@/modules/monitoring-core/adapters/titan-live/configuration';
import type { VendorValidationError } from '../../ports/preflight-provider';
import {
  TitanPreflightDiagnosticError,
  type TitanPreflightDiagnostic,
} from '../../domain/preflight-diagnostics';
import { parseValidationResponseProfiles, versionAllowsValidationShape } from '../../domain/validation-response-profile';

export class TitanImportValidationTransport {
  constructor(
    private readonly device: TitanLiveDeviceConfiguration,
    private readonly softwareVersion: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async validate(service: Record<string, unknown>): Promise<
    | { valid: true }
    | { valid: false; errors: VendorValidationError[] }
  > {
    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      Math.min(Math.max(this.device.timeoutMs, 1_000), 15_000),
    );
    try {
      const response = await this.fetcher(
        `${this.device.baseUrl}/api/v1/servicesmngt/services/validate`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `Basic ${Buffer.from(`${this.device.username}:${this.device.password}`).toString('base64')}`,
          },
          body: JSON.stringify(service),
          cache: 'no-store',
          redirect: 'error',
          signal: controller.signal,
        },
      );
      const durationMs = Date.now() - startedAt;
      const contentType = response.headers.get('content-type');
      const rawBody = response.status === 204 ? '' : await response.text();
      const responseBodyLength = Buffer.byteLength(rawBody, 'utf8');
      const diagnosticBase = {
        stage: 'vendor-validation' as const,
        method: 'POST' as const,
        endpointPath: '/api/v1/servicesmngt/services/validate' as const,
        status: response.status,
        contentType,
        responseBodyLength,
        durationMs,
      };
      if (response.status === 401 || response.status === 403) {
        throw new TitanPreflightDiagnosticError(
          'TITAN_PREFLIGHT_AUTH_FAILED',
          { ...diagnosticBase, responseShape: classifyResponseBody(rawBody).shape, reason: 'Vendor rejected authentication or authorization.' },
        );
      }
      if (response.status === 204) return { valid: true };
      const responseClassification = classifyResponseBody(rawBody);
      if (response.status === 200) {
        const profiles = parseValidationResponseProfiles();
        if (
          versionAllowsValidationShape(profiles, this.softwareVersion, responseClassification.shape)
        ) {
          return { valid: true };
        }
      }
      if (response.status === 400 || response.status === 404) {
        let body: unknown;
        try {
          body = rawBody ? JSON.parse(rawBody) : [];
        } catch {
          body = [];
        }
        return {
          valid: false,
          errors: normalizeVendorErrors(body),
        };
      }
      throw new TitanPreflightDiagnosticError(
        'TITAN_PREFLIGHT_VENDOR_RESULT_UNVERIFIED',
        {
          ...diagnosticBase,
          responseShape: responseClassification.shape,
          reason: response.status === 200
            ? `HTTP 200 ${responseClassification.shape} is not explicitly approved for exact software version ${this.softwareVersion}.`
            : `Unsupported vendor status ${response.status}; documented validation success is 204.`,
          sanitizedVendorError: sanitizeSingleVendorError(rawBody),
        },
      );
    } catch (error) {
      if (controller.signal.aborted) {
        throw new TitanPreflightDiagnosticError(
          'TITAN_PREFLIGHT_TIMEOUT',
          timeoutDiagnostic(Date.now() - startedAt),
        );
      }
      if (error instanceof Error && error.message.startsWith('TITAN_PREFLIGHT_')) throw error;
      throw new TitanPreflightDiagnosticError(
        'TITAN_PREFLIGHT_NETWORK_ERROR',
        {
          ...timeoutDiagnostic(Date.now() - startedAt),
          reason: 'Vendor validation transport failed without a verifiable response.',
        },
      );
    } finally {
      clearTimeout(timer);
    }
  }

}

function normalizeVendorErrors(value: unknown): VendorValidationError[] {
  if (!Array.isArray(value)) {
    return [{ code: 'VENDOR_VALIDATION_REJECTED', message: 'TITAN rejected the Service validation request.' }];
  }

  return value.map((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { code: 'VENDOR_VALIDATION_ERROR', message: 'TITAN reported a validation error.' };
    }
    const record = entry as Record<string, unknown>;
    return {
      code: typeof record.Code === 'string'
        ? record.Code
        : typeof record.code === 'string'
          ? record.code
          : 'VENDOR_VALIDATION_ERROR',
      message: typeof record.Message === 'string'
        ? record.Message
        : typeof record.message === 'string'
          ? record.message
          : 'TITAN reported a validation error.',
      path: typeof record.Path === 'string'
        ? record.Path
        : typeof record.path === 'string'
          ? record.path
          : undefined,
    };
  });
}

function timeoutDiagnostic(durationMs: number): TitanPreflightDiagnostic {
  return {
    stage: 'vendor-validation',
    method: 'POST',
    endpointPath: '/api/v1/servicesmngt/services/validate',
    status: null,
    contentType: null,
    responseBodyLength: null,
    durationMs,
    reason: 'Vendor validation exceeded the configured timeout.',
  };
}

function sanitizeSingleVendorError(rawBody: string): string | undefined {
  if (!rawBody) return undefined;
  try {
    const parsed: unknown = JSON.parse(rawBody);
    return normalizeVendorErrors(parsed)
      .map((error) => `${error.path ? `${error.path}: ` : ''}${error.message}`)
      .join('; ')
      .slice(0, 500);
  } catch {
    return 'Vendor returned a non-JSON response.';
  }

  function classifyResponseBody(rawBody: string): {
    shape: import('../../domain/preflight-diagnostics').ValidationResponseShape;
  } {
    if (rawBody.length === 0) return { shape: 'empty-body' };
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return { shape: 'invalid-json' };
    }
    if (Array.isArray(parsed)) {
      return { shape: parsed.length === 0 ? 'empty-json-array' : 'non-empty-json-array' };
    }
    if (parsed && typeof parsed === 'object') {
      return {
        shape: Object.keys(parsed).length === 0
          ? 'empty-json-object'
          : 'non-empty-json-object',
      };
    }
    return { shape: 'unexpected-response-type' };
  }
}

function classifyResponseBody(rawBody: string): {
  shape: import('../../domain/preflight-diagnostics').ValidationResponseShape;
} {
  if (rawBody.length === 0) return { shape: 'empty-body' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return { shape: 'invalid-json' };
  }
  if (Array.isArray(parsed)) {
    return { shape: parsed.length === 0 ? 'empty-json-array' : 'non-empty-json-array' };
  }
  if (parsed && typeof parsed === 'object') {
    return {
      shape: Object.keys(parsed).length === 0
        ? 'empty-json-object'
        : 'non-empty-json-object',
    };
  }
  return { shape: 'unexpected-response-type' };
}

