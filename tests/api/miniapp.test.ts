import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth/farcaster', () => ({
  verifyQuickAuthToken: vi.fn(async (token: string) => (token === 'good-token' ? '424242' : null)),
  lookupFarcasterProfile: vi.fn(async () => ({ username: 'real-name', displayName: 'Real', pfpUrl: undefined })),
}));

import miniapp from '@/pages/api/auth/miniapp';
import { getUserByFid, verifiedUsername } from '@/db/user';
import { decodeSession, SESSION_COOKIE } from '@/lib/auth/session';
import { invoke, setCookies } from '../helpers/http';

function signedSession(cookies: string[]): string | null {
  const cookie = cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  return cookie ? cookie.split(';')[0].slice(SESSION_COOKIE.length + 1) : null;
}

describe('POST /api/auth/miniapp', () => {
  it('issues no session without a Quick Auth token', async () => {
    const res = await invoke(miniapp, { method: 'POST', body: { fid: '424242', username: 'spoofed' } });
    expect(res.status).toBe(200);
    expect(res.body.verified).toBe(false);
    expect(signedSession(setCookies(res))).toBeNull();
    const user = await getUserByFid('424242');
    expect(user && verifiedUsername(user)).toBeFalsy();
  });

  it('rejects an invalid token or a mismatched fid', async () => {
    const bad = await invoke(miniapp, { method: 'POST', body: { fid: '424242', quickAuthToken: 'forged' } });
    expect(bad.status).toBe(401);
    const mismatch = await invoke(miniapp, { method: 'POST', body: { fid: '1', quickAuthToken: 'good-token' } });
    expect(mismatch.status).toBe(401);
  });

  it('issues a signed session with the trusted username when the token verifies', async () => {
    const res = await invoke(miniapp, {
      method: 'POST',
      body: { fid: '424242', username: 'spoofed', quickAuthToken: 'good-token' },
    });
    expect(res.status).toBe(200);
    expect(res.body.verified).toBe(true);

    const session = decodeSession(signedSession(setCookies(res)));
    const user = await getUserByFid('424242');
    expect(session?.uid).toBe(user?.id);
    expect(user && verifiedUsername(user)).toBe('real-name');
  });

  it("doesn't let an unverified call overwrite a verified username", async () => {
    await invoke(miniapp, { method: 'POST', body: { fid: '424242', username: 'spoofed-again' } });
    const user = await getUserByFid('424242');
    expect(user && verifiedUsername(user)).toBe('real-name');
  });
});
