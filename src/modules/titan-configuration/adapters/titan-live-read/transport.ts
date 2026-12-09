import type { ZodType, ZodTypeDef } from 'zod';
import type { TitanLiveDeviceConfiguration } from '@/modules/monitoring-core/adapters/titan-live/configuration';

const MAX_RESPONSE_BYTES = 10 * 1024 * 1024;

export class TitanConfigurationReadTransport {
  private requests = 0;
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(
    private readonly device: TitanLiveDeviceConfiguration,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async get<T>(path: string, schema: ZodType<T, ZodTypeDef, unknown>): Promise<T> {
    if (this.inFlight.has(path)) throw new Error('TITAN_READ_REQUEST_LIMIT');
    if (this.requests >= 4) throw new Error('TITAN_READ_REQUEST_LIMIT');
    this.requests += 1;
    const request = this.execute(path, schema).finally(() => this.inFlight.delete(path));
    this.inFlight.set(path, request);
    return request;
  }

  private async execute<T>(path: string, schema: ZodType<T, ZodTypeDef, unknown>): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      Math.min(Math.max(this.device.timeoutMs, 1_000), 15_000),
    );
    try {
      const response = await this.fetcher(`${this.device.baseUrl}${path}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Basic ${Buffer.from(`${this.device.username}:${this.device.password}`).toString('base64')}`,
        },
        cache: 'no-store',
        redirect: 'error',
        signal: controller.signal,
      });
      if (response.status === 401 || response.status === 403) {
        throw new Error('TITAN_READ_AUTH_FAILED');
      }
      if (response.status === 404 || response.status === 405) {
        throw new Error('TITAN_READ_ENDPOINT_UNSUPPORTED');
      }
      if (!response.ok) throw new Error('TITAN_READ_NETWORK_ERROR');
      if (!response.headers.get('content-type')?.toLowerCase().includes('application/json')) {
        throw new Error('TITAN_READ_SCHEMA_INVALID');
      }
      const declaredLength = Number(response.headers.get('content-length'));
      if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_BYTES) {
        throw new Error('TITAN_READ_SCHEMA_INVALID');
      }
      let body: unknown;
      try {
        const text = await response.text();
        if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) {
          throw new Error('TITAN_READ_SCHEMA_INVALID');
        }
        body = JSON.parse(text);
      } catch {
        throw new Error('TITAN_READ_SCHEMA_INVALID');
      }
      const result = schema.safeParse(body);
      if (!result.success) throw new Error('TITAN_READ_SCHEMA_INVALID');
      return result.data;
    } catch (error) {
      if (controller.signal.aborted) throw new Error('TITAN_READ_TIMEOUT');
      if (error instanceof Error && error.message.startsWith('TITAN_READ_')) throw error;
      throw new Error('TITAN_READ_NETWORK_ERROR');
    } finally {
      clearTimeout(timer);
    }
  }
}

