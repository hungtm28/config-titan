import 'server-only';

import { createHmac, timingSafeEqual } from 'node:crypto';
import type { InternalRole } from '../domain/internal-role';
import { canAccess } from '../domain/internal-role';

export type { InternalRole } from '../domain/internal-role';

const cookieName = 'headend_internal_session';
const maxAge = 8 * 60 * 60;

function secret() {
  const value = process.env.HEADEND_INTERNAL_SESSION_SECRET;
  if (!value) throw new Error('INTERNAL_SESSION_NOT_CONFIGURED');
  return value;
}

function validPassword(left: string, right?: string) {
  if (!right) return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function authenticatePassphrase(passphrase: string): InternalRole | undefined {
  if (validPassword(passphrase, process.env.HEADEND_ADMIN_PASSPHRASE)) return 'admin';
  if (validPassword(passphrase, process.env.HEADEND_OPERATOR_PASSPHRASE)) return 'operator';
  if (validPassword(passphrase, process.env.HEADEND_VIEWER_PASSPHRASE)) return 'viewer';
  return undefined;
}

export function internalSessionConfiguration() {
  return Boolean(
    process.env.HEADEND_INTERNAL_SESSION_SECRET
    && process.env.HEADEND_VIEWER_PASSPHRASE
    && process.env.HEADEND_OPERATOR_PASSPHRASE
    && process.env.HEADEND_ADMIN_PASSPHRASE,
  );
}

function encode(value: object) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signature(payload: string) {
  return createHmac('sha256', secret()).update(payload).digest('base64url');
}

export function createSessionCookie(role: InternalRole) {
  const payload = encode({ role, issuedAt: Date.now(), expiresAt: Date.now() + maxAge * 1000 });
  return `${cookieName}=${payload}.${signature(payload)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}

export function readSession(request: Request): InternalRole | undefined {
  const cookie = request.headers.get('cookie')
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`));
  if (!cookie) return undefined;
  try {
    const value = cookie.slice(cookieName.length + 1);
    const [payload, signed] = value.split('.');
    if (!payload || !signed || signed !== signature(payload)) return undefined;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString()) as {
      role: InternalRole;
      expiresAt: number;
    };
    if (data.expiresAt <= Date.now() || !['viewer', 'operator', 'admin'].includes(data.role)) return undefined;
    return data.role;
  } catch {
    return undefined;
  }
}

export function clearSessionCookie() {
  return `${cookieName}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`;
}
