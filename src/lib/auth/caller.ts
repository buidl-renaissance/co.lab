import type { IncomingHttpHeaders } from 'http';
import { verifyAccessToken } from '@/lib/jwt';
import { validateApiKey } from '@/db/auth';
import { getUserById, verifiedUsername, type User } from '@/db/user';
import { decodeSession, parseCookies, SESSION_COOKIE } from './session';
import { FULL_ACCESS } from './scopes';
import { isAllowedOrigin } from '@/lib/http/cors';
import type { Principal } from './access';

export type CallerAuthMethod = 'jwt' | 'api_key' | 'session';

export interface Caller extends Principal {
  user: User;
  scopes: string[];
  method: CallerAuthMethod;
}

export interface CallerResult {
  caller: Caller | null;
  /** Set when credentials were presented but rejected. */
  error?: string;
}

interface RequestLike {
  headers: IncomingHttpHeaders;
  method?: string;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

async function toCaller(userId: string, scopes: string[], method: CallerAuthMethod): Promise<Caller | null> {
  const user = await getUserById(userId);
  if (!user) return null;
  return { userId: user.id, username: verifiedUsername(user), user, scopes, method };
}

/**
 * Identify the caller from a co.lab access JWT, a `clb_` API key, or a signed session cookie.
 * Signed sessions are only issued after Farcaster identity is verified. A presented but invalid
 * Bearer token never falls back to the cookie.
 */
export async function resolveCaller(req: RequestLike): Promise<CallerResult> {
  const authHeader = req.headers.authorization;
  if (authHeader) {
    if (!authHeader.startsWith('Bearer ')) {
      return { caller: null, error: 'Invalid Authorization header format. Use: Bearer <token>' };
    }
    const token = authHeader.slice('Bearer '.length).trim();

    if (token.startsWith('clb_')) {
      const key = await validateApiKey(token);
      if (!key) return { caller: null, error: 'Invalid or expired API key' };
      const caller = await toCaller(key.userId, key.scopes, 'api_key');
      return caller ? { caller } : { caller: null, error: 'Unknown user' };
    }

    const payload = await verifyAccessToken(token);
    if (!payload) return { caller: null, error: 'Invalid or expired access token' };
    const caller = await toCaller(payload.sub, payload.scopes, 'jwt');
    return caller ? { caller } : { caller: null, error: 'Unknown user' };
  }

  const session = decodeSession(parseCookies(req.headers.cookie)[SESSION_COOKIE]);
  if (!session) return { caller: null };

  const origin = req.headers.origin;
  if (!SAFE_METHODS.has((req.method || 'GET').toUpperCase()) && origin && !isAllowedOrigin(origin)) {
    return { caller: null, error: 'Cross-origin request rejected' };
  }

  const caller = await toCaller(session.uid, [FULL_ACCESS], 'session');
  return { caller };
}
