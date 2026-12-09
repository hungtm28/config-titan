export type TitanConfigurationReadMode = 'synthetic' | 'real-read-only';

export const TITAN_CONFIGURATION_PATHS = {
  version: '/api/v1/system/information/version',
  jobs: '/api/v1/servicesmngt/services?lite=1',
  jobStates: '/api/v1/servicesmngt/services/state',
  job: (uid: string) => `/api/v1/servicesmngt/services/${encodeURIComponent(uid)}`,
} as const;

export type TitanReadProviderFailure =
  | 'TITAN_READ_NOT_CONFIGURED'
  | 'TITAN_READ_MODE_INVALID'
  | 'TITAN_READ_DEVICE_NOT_ALLOWED'
  | 'TITAN_READ_DEVICE_IDENTITY_MISMATCH'
  | 'TITAN_READ_VERSION_UNSUPPORTED'
  | 'TITAN_READ_JOB_NOT_FOUND'
  | 'TITAN_READ_JOB_UID_MISMATCH'
  | 'TITAN_READ_TEMPLATE_INCOMPLETE'
  | 'TITAN_READ_SCHEMA_INVALID'
  | 'TITAN_READ_AUTH_FAILED'
  | 'TITAN_READ_TIMEOUT'
  | 'TITAN_READ_ENDPOINT_UNSUPPORTED'
  | 'TITAN_READ_REQUEST_LIMIT'
  | 'TITAN_READ_NETWORK_ERROR';

export function titanReadMode(environment: NodeJS.ProcessEnv = process.env): TitanConfigurationReadMode {
  if (environment.VERCEL) throw new Error('TITAN_READ_NOT_CONFIGURED');
  const configured = environment.HEADEND_TITAN_CONFIGURATION_READ_MODE?.trim();
  if (!configured) return 'synthetic';
  if (configured === 'synthetic' || configured === 'real-read-only') return configured;
  throw new Error('TITAN_READ_MODE_INVALID');
}

export function sanitizedTitanReadError(error: unknown) {
  const allowed = new Set<TitanReadProviderFailure>([
    'TITAN_READ_NOT_CONFIGURED',
    'TITAN_READ_MODE_INVALID',
    'TITAN_READ_DEVICE_NOT_ALLOWED',
    'TITAN_READ_DEVICE_IDENTITY_MISMATCH',
    'TITAN_READ_VERSION_UNSUPPORTED',
    'TITAN_READ_JOB_NOT_FOUND',
    'TITAN_READ_JOB_UID_MISMATCH',
    'TITAN_READ_TEMPLATE_INCOMPLETE',
    'TITAN_READ_SCHEMA_INVALID',
    'TITAN_READ_AUTH_FAILED',
    'TITAN_READ_TIMEOUT',
    'TITAN_READ_ENDPOINT_UNSUPPORTED',
    'TITAN_READ_REQUEST_LIMIT',
    'TITAN_READ_NETWORK_ERROR',
  ]);
  const raw = error instanceof Error ? error.message.split(':')[0] : '';
  return allowed.has(raw as TitanReadProviderFailure) ? raw : 'TITAN_READ_NETWORK_ERROR';
}

