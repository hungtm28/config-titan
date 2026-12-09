import type { TitanLiveDeviceConfiguration } from '@/modules/monitoring-core/adapters/titan-live/configuration';
import type { JsonValue } from '@/lib/comparison/types';
import { titanCompleteServiceSchema } from '../titan-live-read/schemas';

export type TitanCreateResult =
  | { status: 'accepted'; httpStatus: 200 | 204; messages?: unknown }
  | { status: 'rejected'; httpStatus: 400; errors: unknown }
  | { status: 'uncertain'; message: string };

export class TitanImportTransport {
  constructor(
    private readonly device: TitanLiveDeviceConfiguration,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async create(
    service: JsonValue,
  ): Promise<TitanCreateResult> {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      Math.min(Math.max(this.device.timeoutMs, 1_000), 15_000),
    );
    try {
      const response = await this.fetcher(
        `${this.device.baseUrl}/api/v1/servicesmngt/services?new2110UIDs=1&keep2110SDPs=1`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `Basic ${Buffer.from(`${this.device.username}:${this.device.password}`).toString('base64')}`,
          },
          body: JSON.stringify([service]),
          cache: 'no-store',
          redirect: 'error',
          signal: controller.signal,
        },
      );
      if (response.status === 204) return { status: 'accepted', httpStatus: 204 };
      if (response.status === 200) {
        return {
          status: 'accepted',
          httpStatus: 200,
          messages: await safeJson(response),
        };
      }
      if (response.status === 400) {
        return { status: 'rejected', httpStatus: 400, errors: await safeJson(response) };
      }
      return {
        status: 'uncertain',
        message: `Vendor returned unverified status ${response.status}.`,
      };
    } catch (error) {
      if (controller.signal.aborted) {
        return { status: 'uncertain', message: 'Vendor request timed out; result is ambiguous.' };
      }
      return { status: 'uncertain', message: 'Vendor result is ambiguous after transport failure.' };
    } finally {
      clearTimeout(timer);
    }
  }

  async readback(uid: string) {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      Math.min(Math.max(this.device.timeoutMs, 1_000), 15_000),
    );
    try {
      const response = await this.fetcher(
        `${this.device.baseUrl}/api/v1/servicesmngt/services/${encodeURIComponent(uid)}`,
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Basic ${Buffer.from(`${this.device.username}:${this.device.password}`).toString('base64')}`,
          },
          cache: 'no-store',
          redirect: 'error',
          signal: controller.signal,
        },
      );
      if (response.status !== 200) return null;
      const parsed = titanCompleteServiceSchema.safeParse(await response.json());
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async listJobs() {
    const response = await this.fetcher(
        `${this.device.baseUrl}/api/v1/servicesmngt/services?lite=1`,
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Basic ${Buffer.from(`${this.device.username}:${this.device.password}`).toString('base64')}`,
          },
          cache: 'no-store',
          redirect: 'error',
        },
    );
    if (response.status !== 200) return null;
    const body: unknown = await response.json();
    if (!Array.isArray(body)) return null;
    return body.filter((item) =>
      item && typeof item === 'object' && !Array.isArray(item)
      && typeof (item as Record<string, unknown>).UID === 'string',
    ) as Array<Record<string, unknown>>;
  }
}

async function safeJson(response: Response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

