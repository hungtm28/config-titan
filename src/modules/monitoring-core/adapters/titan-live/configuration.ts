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
  | { configured: false; reason: 'disabled' | 'not-configured' | 'invalid-configuration' };

export function titanLiveConfiguration(
  environment: NodeJS.ProcessEnv = process.env,
  expectedManagementAddress?: string | null,
): TitanLiveConfigurationResult {
  if (environment.HEADEND_MONITORING_REAL_POLLING_ENABLED !== '1') {
    return { configured: false, reason: 'disabled' };
  }
  const values = {
    allowlist: splitAllowlist(environment.HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS),
    baseUrl: environment.HEADEND_TITAN_LIVE_BASE_URL,
    username: environment.HEADEND_TITAN_LIVE_USERNAME,
    password: environment.HEADEND_TITAN_LIVE_PASSWORD,
  };
  if (!values.baseUrl || !values.username || !values.password || values.allowlist.length === 0) {
    return { configured: false, reason: 'not-configured' };
  }
  if (values.allowlist.length !== 1 || values.allowlist[0] !== ALLOWED_DEVICE_ID) {
    return { configured: false, reason: 'invalid-configuration' };
  }
  let url: URL;
  try {
    url = new URL(values.baseUrl);
  } catch {
    return { configured: false, reason: 'invalid-configuration' };
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    return { configured: false, reason: 'invalid-configuration' };
  }
  if (expectedManagementAddress && url.hostname !== expectedManagementAddress) {
    return { configured: false, reason: 'invalid-configuration' };
  }
  if (environment.HEADEND_TITAN_LIVE_TLS_VERIFY === '0') {
    return { configured: false, reason: 'invalid-configuration' };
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
