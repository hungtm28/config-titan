import type { ZodType } from 'zod';
import type { TitanLiveDeviceConfiguration } from './configuration';

export class TitanLiveHttpTransport {
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(
    private readonly device: TitanLiveDeviceConfiguration,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async get<T>(path: string, schema: ZodType<T>, signal?: AbortSignal): Promise<T> {
    const existing = this.inFlight.get(path);
    if (existing) return existing as Promise<T>;
    const request = this.request(path, schema, signal).finally(() => this.inFlight.delete(path));
    this.inFlight.set(path, request);
    return request;
  }

  private async request<T>(path: string, schema: ZodType<T>, signal?: AbortSignal): Promise<T> {
    const response = await this.fetcher(`${this.device.baseUrl}${path}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Basic ${Buffer.from(`${this.device.username}:${this.device.password}`).toString('base64')}`,
      },
      cache: 'no-store',
      signal,
    });
    if (response.status === 401 || response.status === 403) throw new Error('PROVIDER_AUTH_ERROR');
    if (!response.ok) throw new Error(response.status === 404 ? 'PROVIDER_ENDPOINT_UNSUPPORTED' : 'PROVIDER_NETWORK_ERROR');
    const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
    if (!contentType.includes('application/json')) throw new Error('PROVIDER_SCHEMA_ERROR');
    let value: unknown;
    try {
      value = await response.json();
    } catch {
      throw new Error('PROVIDER_SCHEMA_ERROR');
    }
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new Error('PROVIDER_SCHEMA_ERROR');
    return parsed.data;
  }
}
