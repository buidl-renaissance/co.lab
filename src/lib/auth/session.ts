import { createHmac, timingSafeEqual } from 'crypto';
import type { NextApiRequest, NextApiResponse } from 'next';
import { DEV_JWT_SECRET } from '@/lib/jwt';

export const SESSION_COOKIE = 'colab_session';
export const SESSION_TTL_SECONDS = 24 * 60 * 60;

export interface SessionPayload {
  uid: string;
  iat: number;
  exp: number;
}

function sessionSecret(): string {
  return process.env.SESSION_SECRET || process.env.JWT_SECRET || DEV_JWT_SECRET;
}

function sign(data: string): string {
  return createHmac('sha256', sessionSecret()).update(data).digest('base64url');
}

/** HMAC-signed, expiring JSON value for cookies. `purpose` keeps one kind from being replayed as another. */
export function encodeSigned(purpose: string, payload: Record<string, unknown> & { exp: number }): string {
  const data = Buffer.from(JSON.stringify({ ...payload, pur: purpose })).toString('base64url');
  return `${data}.${sign(data)}`;
}

export function decodeSigned<T extends { exp: number }>(
  purpose: string,
  value: string | undefined | null,
  nowSeconds = Math.floor(Date.now() / 1000)
): T | null {
  if (!value) return null;
  const [data, signature, extra] = value.split('.');
  if (!data || !signature || extra !== undefined) return null;

  const expected = Buffer.from(sign(data));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  try {
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as T & { pur?: string };
    if (payload.pur !== purpose) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSeconds) return null;
    return payload;
  } catch {
    return null;
  }
}

export function encodeSession(userId: string, nowSeconds = Math.floor(Date.now() / 1000)): string {
  return encodeSigned('session', { uid: userId, iat: nowSeconds, exp: nowSeconds + SESSION_TTL_SECONDS });
}

export function decodeSession(
  value: string | undefined | null,
  nowSeconds = Math.floor(Date.now() / 1000)
): SessionPayload | null {
  const payload = decodeSigned<SessionPayload>('session', value, nowSeconds);
  if (!payload || typeof payload.uid !== 'string' || !payload.uid) return null;
  return payload;
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const name = part.slice(0, index).trim();
    if (!name || name in cookies) continue;
    try {
      cookies[name] = decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      cookies[name] = part.slice(index + 1).trim();
    }
  }
  return cookies;
}

export function readSession(req: NextApiRequest): SessionPayload | null {
  return decodeSession(parseCookies(req.headers.cookie)[SESSION_COOKIE]);
}

export function cookieAttributes(maxAge: number): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function sessionCookie(userId: string): string {
  return `${SESSION_COOKIE}=${encodeSession(userId)}; ${cookieAttributes(SESSION_TTL_SECONDS)}`;
}

export function clearedSessionCookie(): string {
  return `${SESSION_COOKIE}=; ${cookieAttributes(0)}`;
}

export function appendSetCookie(res: NextApiResponse, cookie: string): void {
  const existing = res.getHeader('Set-Cookie');
  const list = existing === undefined ? [] : Array.isArray(existing) ? existing.map(String) : [String(existing)];
  res.setHeader('Set-Cookie', [...list, cookie]);
}

/**
 * Issue a signed session. Call only after the user's Farcaster identity has been verified.
 * The legacy `user_session` cookie is still written for older UI code but grants nothing.
 */
export function setVerifiedSession(res: NextApiResponse, userId: string): void {
  appendSetCookie(res, sessionCookie(userId));
  appendSetCookie(res, `user_session=${userId}; ${cookieAttributes(SESSION_TTL_SECONDS)}`);
}
