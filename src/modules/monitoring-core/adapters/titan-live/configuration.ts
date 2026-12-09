const ALLOWED_DEVICE_ID = 'hn-transcoder-191';

export interface TitanLiveDeviceConfiguration {
  deviceId: string;
  baseUrl: string;
  username: string;
  password: string;
  timeoutMs: number;
}

export type TitanLiveConfigurationResult =
  | { configured: true; device: TitanLiveDeviceConfiguration }
  | { configured: false; reason: TitanLiveConfigurationRejection };

export type TitanLiveConfigurationRejection =
  | 'disabled'
  | 'not-enabled'
  | 'approval-missing'
  | 'allowlist-invalid'
  | 'role-invalid'
  | 'base-url-missing'
  | 'credentials-missing'
  | 'base-url-invalid'
  | 'base-url-host-mismatch'
  | 'tls-policy-invalid'
  | 'concurrency-invalid';

export function titanLiveConfiguration(
  environment: NodeJS.ProcessEnv = process.env,
  expectedManagementAddress?: string | null,
): TitanLiveConfigurationResult {
  if (environment.HEADEND_MONITORING_REAL_POLLING_ENABLED !== '1') {
    return { configured: false, reason: 'not-enabled' };
  }
  const values = {
    allowlist: splitAllowlist(environment.HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS),
    baseUrl: environment.HEADEND_TITAN_LIVE_BASE_URL,
    username: environment.HEADEND_TITAN_LIVE_USERNAME,
    password: environment.HEADEND_TITAN_LIVE_PASSWORD,
    role: environment.HEADEND_TITAN_LIVE_ROLE,
    approved: environment.HEADEND_TITAN_LIVE_REAL_MONITORING_APPROVED,
  };
  if (values.approved !== '1') return { configured: false, reason: 'approval-missing' };
  if (values.allowlist.length !== 1 || values.allowlist[0] !== ALLOWED_DEVICE_ID) return { configured: false, reason: 'allowlist-invalid' };
  if (values.role !== 'Monitoring') return { configured: false, reason: 'role-invalid' };
  if (validatedConcurrency(environment).reason) return { configured: false, reason: 'concurrency-invalid' };
  if (!values.baseUrl) return { configured: false, reason: 'base-url-missing' };
  if (!values.username || !values.password) return { configured: false, reason: 'credentials-missing' };
  let url: URL;
  try {
    url = new URL(values.baseUrl);
  } catch {
    return { configured: false, reason: 'base-url-invalid' };
  }
  if (
    !['http:', 'https:'].includes(url.protocol)
    || url.username || url.password || url.search || url.hash
    || (url.pathname && url.pathname !== '/')
  ) {
    return { configured: false, reason: 'base-url-invalid' };
  }
  if (url.protocol === 'http:' && environment.HEADEND_TITAN_LIVE_ALLOW_INSECURE_HTTP !== '1') {
    return { configured: false, reason: 'tls-policy-invalid' };
  }
  if (expectedManagementAddress && url.hostname !== expectedManagementAddress) {
    return { configured: false, reason: 'base-url-host-mismatch' };
  }
  if (environment.HEADEND_TITAN_LIVE_TLS_VERIFY !== '1') {
    return { configured: false, reason: 'tls-policy-invalid' };
  }
  const timeoutMs = positiveNumber(environment.HEADEND_TITAN_LIVE_TIMEOUT_MS, 10_000);
  return {
    configured: true,
    device: {
      deviceId: ALLOWED_DEVICE_ID,
      baseUrl: url.href.replace(/\/+$/, ''),
      username: values.username,
      password: values.password,
      timeoutMs,
    },
  };
}

function splitAllowlist(value: string | undefined) {
  return [...new Set((value ?? '').split(',').map((item) => item.trim()).filter(Boolean))];
}

function positiveNumber(value: string | undefined, fallback: number) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 1_000 ? number : fallback;
}

export function validatedConcurrency(environment: NodeJS.ProcessEnv = process.env) {
  const task = Number(environment.HEADEND_MONITORING_CONCURRENCY ?? '1');
  const http = Number(environment.HEADEND_TITAN_LIVE_HTTP_CONCURRENCY ?? '1');
  const allowed = new Set([1, 4, 8, 12, 16]);
  if (!allowed.has(task) || !allowed.has(http)) return { task, http, reason: 'limit-invalid' as const };
  if (http > task) return { task, http, reason: 'http-exceeds-task' as const };
  if ((task > 1 || http > 1) && environment.HEADEND_TITAN_LIVE_MULTI_DEVICE_ROLLOUT_APPROVED !== '1') {
    return { task, http, reason: 'approval-missing' as const };
  }
  return { task, http, reason: null };
}
