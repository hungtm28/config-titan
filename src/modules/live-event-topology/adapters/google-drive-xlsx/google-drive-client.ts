import 'server-only';

import { GoogleAuth } from 'google-auth-library';
import type { DriveClient, DriveFileMetadata } from './drive-types';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const READONLY_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';

function credentials() {
  const json = process.env.GOOGLE_SERVICE_ACCOUNT_CREDENTIALS_JSON;
  if (json) return JSON.parse(json) as { client_email: string; private_key: string };
  const client_email = process.env.GOOGLE_SERVICE_ACCOUNT_CLIENT_EMAIL;
  const private_key = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!client_email || !private_key) throw new Error('DRIVE_NOT_CONFIGURED');
  return { client_email, private_key };
}

export class GoogleDriveRestClient implements DriveClient {
  private readonly auth = new GoogleAuth({
    credentials: credentials(),
    scopes: [READONLY_SCOPE],
  });

  private async headers() {
    const client = await this.auth.getClient();
    return await client.getRequestHeaders();
  }

  async getMetadata(fileId: string): Promise<DriveFileMetadata> {
    const headers = await this.headers();
    const params = new URLSearchParams({
      fields: 'id,name,mimeType,size,modifiedTime,version,md5Checksum',
    });
    const response = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?${params}`, {
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`DRIVE_METADATA_${response.status}`);
    const data = await response.json() as Omit<DriveFileMetadata, 'size'> & { size?: string };
    return { ...data, size: Number(data.size ?? 0) };
  }

  async downloadXlsx(fileId: string, maxBytes: number): Promise<Uint8Array> {
    const headers = await this.headers();
    const response = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, {
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`DRIVE_DOWNLOAD_${response.status}`);
    const length = Number(response.headers.get('content-length'));
    if (Number.isFinite(length) && length > maxBytes) throw new Error('DRIVE_FILE_TOO_LARGE');
    if (!response.body) throw new Error('DRIVE_EMPTY_RESPONSE');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error('DRIVE_FILE_TOO_LARGE');
      }
      chunks.push(value);
    }
    const result = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      result.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return result;
  }
}
