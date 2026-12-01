import { Wallet } from 'ethers';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import start from '@/pages/api/auth/renaissance/start';
import complete from '@/pages/api/auth/renaissance/complete';
import status from '@/pages/api/auth/renaissance/status';
import { decodeSession, SESSION_COOKIE } from '@/lib/auth/session';
import { renaissanceAuthMessage } from '@/lib/auth/renaissance';
import { getUserByFid, verifiedUsername } from '@/db/user';
import { invoke, setCookies } from '../helpers/http';

const wallet = Wallet.createRandom();
const peopleUser = {
  id: 42,
  username: 'renaissance-john',
  displayName: 'John',
  farcasterId: '424242',
  publicAddress: wallet.address,
  status: 'active',
};

vi.mock('@/lib/auth/farcaster', () => ({
  lookupFarcasterProfile: vi.fn(async () => ({
    username: 'renaissance-john',
    displayName: 'John',
    pfpUrl: undefined,
  })),
}));

vi.mock('@/lib/auth/renaissance', async () => {
  const actual = await vi.importActual<typeof import('@/lib/auth/renaissance')>('@/lib/auth/renaissance');
  return {
    ...actual,
    lookupPeopleUserByAddress: vi.fn(async (address: string) =>
      address.toLowerCase() === wallet.address.toLowerCase() ? peopleUser : null
    ),
  };
});

function cookieHeader(cookies: string[]): string {
  return cookies.map((cookie) => cookie.split(';')[0]).join('; ');
}

function signedSession(cookies: string[]): string | null {
  const cookie = cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  return cookie ? cookie.split(';')[0].slice(SESSION_COOKIE.length + 1) : null;
}

describe('Renaissance QR sign-in', () => {
  beforeAll(() => {
    peopleUser.publicAddress = wallet.address;
  });

  it('starts a session, rejects a bad signature, then completes and issues a cookie', async () => {
    const started = await invoke(start, { method: 'POST' });
    expect(started.status).toBe(200);
    expect(started.body.data.url).toMatch(/^renaissance:\/\/authenticate\?/);
    expect(started.body.data.url).toContain('appName=co.lab');
    expect(started.body.data.url).toContain('callbackUrl=');

    const cookies = cookieHeader(setCookies(started));
    const token = new URL(started.body.data.url).searchParams.get('token');
    expect(token).toBeTruthy();

    const pending = await invoke(status, { method: 'POST', headers: { cookie: cookies } });
    expect(pending.status).toBe(200);
    expect(pending.body.data.state).toBe('pending');
    expect(signedSession(setCookies(pending))).toBeNull();

    const bad = await invoke(complete, {
      method: 'POST',
      body: { token, signature: '0xdead', publicAddress: wallet.address },
    });
    expect(bad.status).toBe(401);

    const signature = await wallet.signMessage(renaissanceAuthMessage(token as string));
    const done = await invoke(complete, {
      method: 'POST',
      body: { token, signature, publicAddress: wallet.address },
    });
    expect(done.status).toBe(200);
    expect(done.body.success).toBe(true);

    const finished = await invoke(status, { method: 'POST', headers: { cookie: cookies } });
    expect(finished.status).toBe(200);
    expect(finished.body.data.state).toBe('completed');
    expect(finished.body.data.user.username).toBe('renaissance-john');

    const session = decodeSession(signedSession(setCookies(finished)));
    const user = await getUserByFid('424242');
    expect(session?.uid).toBe(user?.id);
    expect(user && verifiedUsername(user)).toBe('renaissance-john');
  });

  it('maps Renaissance-only people accounts onto r:{id} fids', async () => {
    const { colabFidFromPeopleUser } = await import('@/lib/auth/renaissance');
    expect(colabFidFromPeopleUser({ id: 7, farcasterId: '-7' })).toBe('r:7');
    expect(colabFidFromPeopleUser({ id: 7, farcasterId: '0' })).toBe('r:7');
    expect(colabFidFromPeopleUser({ id: 7, farcasterId: '99' })).toBe('99');
  });

  it('requires an in-progress cookie to poll status', async () => {
    const res = await invoke(status, { method: 'POST' });
    expect(res.status).toBe(400);
  });
});
