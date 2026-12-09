import type { ZodType, ZodTypeDef } from 'zod';
import type { TitanLiveDeviceConfiguration } from './configuration';
import type { HttpRequestBudget } from './http-budget';

export class TitanLiveHttpTransport {
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private requests = 0;
  private endpointLatencies: number[] = [];

  constructor(
    private readonly device: TitanLiveDeviceConfiguration,
    private readonly fetcher: typeof fetch = fetch,
    private readonly budget?: HttpRequestBudget,
  ) {}

  async get<T>(path: string, schema: ZodType<T, ZodTypeDef, unknown>, signal?: AbortSignal): Promise<T> {
    const existing = this.inFlight.get(path);
    if (existing) return existing as Promise<T>;
    const request = this.request(path, schema, signal).finally(() => this.inFlight.delete(path));
    this.inFlight.set(path, request);
    return request;
  }

  private async request<T>(path: string, schema: ZodType<T, ZodTypeDef, unknown>, signal?: AbortSignal): Promise<T> {
    const startedAt = Date.now();
    this.requests += 1;
    const request = () => this.fetcher(`${this.device.baseUrl}${path}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Basic ${Buffer.from(`${this.device.username}:${this.device.password}`).toString('base64')}`,
      },
      cache: 'no-store',
      redirect: 'error',
      signal,
    });
    const response = await (this.budget ? this.budget.run(request) : request());
    this.endpointLatencies.push(Date.now() - startedAt);
    this.endpointLatencies = this.endpointLatencies.slice(-100);
    if (response.status === 401 || response.status === 403) throw new Error(`PROVIDER_HTTP_${response.status}_AUTH`);
    if (!response.ok) throw new Error(`PROVIDER_HTTP_${response.status}${response.status === 404 ? '_ENDPOINT_UNSUPPORTED' : '_NETWORK'}`);
    const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
    if (!contentType.includes('application/json')) throw new Error('PROVIDER_SCHEMA_ERROR');
    let value: unknown;
    try {
      value = await response.json();
    } catch {
      throw new Error('PROVIDER_SCHEMA_ERROR');
    }
    const parsed = schema.safeParse(value);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const path = issue.path.length ? issue.path.join('.') : 'root';
      const normalizedPath = path.replace(/[^A-Za-z0-9_.]/g, '_').slice(0, 80);
      throw new Error(`PROVIDER_SCHEMA_ERROR:field=${normalizedPath};expected=${issue.code}`);
    }
    return parsed.data;
  }

  requestCount() {
    return this.requests;
  }

  endpointLatencyDiagnostics() {
    const values = this.endpointLatencies;
    return {
      lastEndpointLatencyMs: values.at(-1) ?? null,
      averageEndpointLatencyMs: values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null,
    };
  }
}
