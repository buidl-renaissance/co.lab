import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import registerKey from '@/pages/api/auth/pki/register-key';
import challenge from '@/pages/api/auth/pki/challenge';
import verify from '@/pages/api/auth/pki/verify';
import refresh from '@/pages/api/auth/pki/refresh';
import { invoke } from '../helpers/http';
import { bearerHeaders, makeUser, sessionHeaders } from '../helpers/fixtures';
import { verifyAccessToken } from '@/lib/jwt';
import type { User } from '@/db/user';

function newDeviceKey(): { publicKey: string; privateKey: KeyObject } {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const x = publicKey.export({ format: 'jwk' }).x as string;
  return { publicKey: Buffer.from(x, 'base64url').toString('hex'), privateKey };
}

let alice: User;
let bob: User;

beforeAll(async () => {
  alice = await makeUser('alice-pki');
  bob = await makeUser('bob-pki');
});

describe('POST /api/auth/pki/register-key', () => {
  it('requires a signed web session', async () => {
    const { publicKey } = newDeviceKey();
    const res = await invoke(registerKey, {
      method: 'POST',
      body: { userId: alice.id, publicKey, label: 'Drifter' },
    });
    expect(res.status).toBe(401);
  });

  it('does not accept a bearer token as proof for adding a device', async () => {
    const { publicKey } = newDeviceKey();
    const res = await invoke(registerKey, {
      method: 'POST',
      headers: await bearerHeaders(alice.id),
      body: { publicKey, label: 'Drifter' },
    });
    expect(res.status).toBe(401);
  });

  it("rejects a userId that isn't the session user", async () => {
    const { publicKey } = newDeviceKey();
    const res = await invoke(registerKey, {
      method: 'POST',
      headers: sessionHeaders(bob.id),
      body: { userId: alice.id, publicKey, label: 'Drifter' },
    });
    expect(res.status).toBe(403);
  });

  it('binds the key to the session user, idempotently, and refuses it to anyone else', async () => {
    const { publicKey } = newDeviceKey();
    const first = await invoke(registerKey, {
      method: 'POST',
      headers: sessionHeaders(alice.id),
      body: { publicKey, label: 'Drifter' },
    });
    expect(first.status).toBe(201);

    const again = await invoke(registerKey, {
      method: 'POST',
      headers: sessionHeaders(alice.id),
      body: { publicKey, label: 'Drifter' },
    });
    expect(again.status).toBe(200);
    expect(again.body.data.id).toBe(first.body.data.id);

    const stolen = await invoke(registerKey, {
      method: 'POST',
      headers: sessionHeaders(bob.id),
      body: { publicKey, label: 'Drifter' },
    });
    expect(stolen.status).toBe(409);
  });
});

describe('scoped device tokens', () => {
  it('issues and refreshes tokens with the requested scopes', async () => {
    const { publicKey, privateKey } = newDeviceKey();
    const registered = await invoke(registerKey, {
      method: 'POST',
      headers: sessionHeaders(alice.id),
      body: { publicKey, label: 'Drifter' },
    });
    expect(registered.status).toBe(201);

    const scopes = ['user:read', 'collab:read', 'collab:write'];

    const badScopes = await invoke(verify, {
      method: 'POST',
      body: { publicKey, signature: 'aa', nonce: 'x', scopes: ['collab:everything'] },
    });
    expect(badScopes.status).toBe(400);

    const issued = await invoke(challenge, { method: 'POST', body: { publicKey } });
    expect(issued.status).toBe(200);
    const nonce = issued.body.data.nonce as string;
    const signature = sign(null, Buffer.from(nonce), privateKey).toString('hex');

    const verified = await invoke(verify, { method: 'POST', body: { publicKey, signature, nonce, scopes } });
    expect(verified.status).toBe(200);
    expect(verified.body.data.scopes).toEqual(scopes);
    const access = await verifyAccessToken(verified.body.data.accessToken);
    expect(access?.sub).toBe(alice.id);
    expect(access?.scopes).toEqual(scopes);

    const refreshed = await invoke(refresh, {
      method: 'POST',
      body: { refreshToken: verified.body.data.refreshToken },
    });
    expect(refreshed.status).toBe(200);
    const next = await verifyAccessToken(refreshed.body.data.accessToken);
    expect(next?.scopes).toEqual(scopes);
  });
});
