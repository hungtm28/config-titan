import 'server-only';

import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { readSession } from '../../server/internal-session';
import { canAccess, type InternalRole } from '../../domain/internal-role';

function sameSecret(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function authorizeDriveRequest(request: Request, requiredRole: InternalRole = 'operator') {
  if (canAccess(readSession(request), requiredRole)) return true;
  const expected = process.env.HEADEND_DRIVE_API_TOKEN;
  if (!expected) return false;
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  return supplied.length > 0 && sameSecret(supplied, expected);
}

export function unauthorizedDriveResponse() {
  return NextResponse.json(
    { ok: false, code: 'DRIVE_UNAUTHORIZED', message: 'Drive connector yêu cầu xác thực server-side.' },
    { status: 401 },
  );
}

const messages: Record<string, string> = {
  DRIVE_NOT_CONFIGURED: 'Google Drive backend chưa được cấu hình.',
  DRIVE_FILE_NOT_ALLOWED: 'File ID không nằm trong source allowlist.',
  DRIVE_NOT_XLSX: 'File nguồn không phải XLSX.',
  DRIVE_FILE_TOO_LARGE: 'File XLSX vượt giới hạn được phép.',
  DRIVE_INVALID_SIZE: 'Không xác định được kích thước file hợp lệ.',
  DRIVE_PARSE_NO_EVENTS: 'Workbook không chứa Event có thể xác nhận.',
  DRIVE_UNAUTHORIZED: 'Drive connector yêu cầu xác thực server-side.',
  DRIVE_INVALID_FILE_ID: 'Google Drive URL/File ID không hợp lệ.',
  DRIVE_INVALID_MONTH_YEAR: 'Tháng hoặc năm Checklist không hợp lệ.',
};

export function safeDriveError(error: unknown) {
  const raw = error instanceof Error ? error.message : 'DRIVE_UNKNOWN';
  const code = Object.keys(messages).find((candidate) => raw.includes(candidate))
    ?? (raw.startsWith('DRIVE_') ? raw.replace(/[^A-Z0-9_]/g, '_').slice(0, 40) : 'DRIVE_UNKNOWN');
  const response = {
    ok: false as const,
    code,
    message: messages[code] ?? (/DRIVE_(?:METADATA|DOWNLOAD)_40[13]/.test(code)
      ? 'Google Drive từ chối quyền truy cập file.'
      : /DRIVE_(?:METADATA|DOWNLOAD)_429/.test(code)
        ? 'Google Drive đang giới hạn yêu cầu; thử lại sau.'
        : 'Đồng bộ Google Drive thất bại. Dữ liệu hợp lệ trước đó được giữ nguyên.'),
  };
  return response;
}
