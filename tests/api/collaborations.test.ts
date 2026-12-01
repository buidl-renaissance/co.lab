import { beforeAll, describe, expect, it } from 'vitest';
import listHandler from '@/pages/api/collaborations/index';
import getHandler from '@/pages/api/collaborations/[id]';
import shareHandler from '@/pages/api/collaborations/[id]/share';
import legacyShareHandler from '@/pages/api/collaboration/[id]/share';
import legacyGetHandler from '@/pages/api/collaboration/[id]';
import mcpHandler from '@/pages/api/mcp';
import { getTursoClient } from '@/db/drizzle';
import { invoke } from '../helpers/http';
import { bearerHeaders, makeCollaboration, makeUser, sessionHeaders } from '../helpers/fixtures';
import type { User } from '@/db/user';
import type { Collaboration } from '@/data/collaboration';

let alice: User;
let bob: User;
let mallory: User;
let aliceOwn: Collaboration;
let shared: Collaboration;
let bobOwn: Collaboration;

beforeAll(async () => {
  alice = await makeUser('alice');
  bob = await makeUser('bob');
  mallory = await makeUser('mallory');
  aliceOwn = await makeCollaboration(alice, { title: 'Alice only' });
  shared = await makeCollaboration(alice, { title: 'Alice and Bob', participants: ['bob'] });
  bobOwn = await makeCollaboration(bob, { title: 'Bob only' });
});

describe('GET /api/collaborations', () => {
  it('requires authentication', async () => {
    const res = await invoke(listHandler);
    expect(res.status).toBe(401);
  });

  it('ignores ?username= without auth', async () => {
    const res = await invoke(listHandler, { query: { username: 'alice' } });
    expect(res.status).toBe(401);
  });

  it('rejects an invalid bearer token instead of falling back to the cookie', async () => {
    const res = await invoke(listHandler, {
      headers: { authorization: 'Bearer not-a-jwt', ...sessionHeaders(alice.id) },
    });
    expect(res.status).toBe(401);
  });

  it('rejects the old unsigned user_session cookie', async () => {
    const res = await invoke(listHandler, { headers: { cookie: `user_session=${alice.id}` } });
    expect(res.status).toBe(401);
  });

  it("returns only the caller's collaborations", async () => {
    const res = await invoke(listHandler, { headers: await bearerHeaders(bob.id, ['collab:read']) });
    expect(res.status).toBe(200);
    const ids = res.body.data.map((c: Collaboration) => c.id).sort();
    expect(ids).toEqual([shared.id, bobOwn.id].sort());
  });

  it('scopes the paginated list to the caller, ignoring ?username=', async () => {
    const res = await invoke(listHandler, {
      headers: sessionHeaders(mallory.id),
      query: { limit: '50', username: 'alice' },
    });
    expect(res.status).toBe(200);
    expect(res.body.data.collaborations).toEqual([]);
    expect(res.body.data.total).toBe(0);
  });

  it('requires the collab:read scope', async () => {
    const res = await invoke(listHandler, { headers: await bearerHeaders(alice.id, ['user:read']) });
    expect(res.status).toBe(403);
  });

  it('lists with a Bearer token when tags is stored as a bare string, not JSON', async () => {
    const messy = await makeCollaboration(alice, { title: 'Bare tags' });
    await getTursoClient().execute({
      sql: 'UPDATE collaborations SET tags = ? WHERE id = ?',
      args: ['artwork', messy.id],
    });

    const headers = await bearerHeaders(alice.id, ['collab:read']);
    const res = await invoke(listHandler, { headers });
    expect(res.status).toBe(200);
    const listed = (res.body.data as Collaboration[]).find((c) => c.id === messy.id);
    expect(listed?.tags).toEqual(['artwork']);

    const mcp = await invoke(mcpHandler, {
      method: 'POST',
      headers,
      body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'listCollaborations', arguments: {} } },
    });
    expect(mcp.status).toBe(200);
    const mcpRow = (mcp.body.result.content.data as Collaboration[]).find((c) => c.id === messy.id);
    expect(mcpRow?.tags).toEqual(['artwork']);
  });
});

describe('GET /api/collaborations/[id]', () => {
  it('returns 404 to non-members and anonymous callers', async () => {
    const anon = await invoke(getHandler, { query: { id: aliceOwn.id } });
    expect(anon.status).toBe(404);
    const other = await invoke(getHandler, {
      query: { id: aliceOwn.id },
      headers: await bearerHeaders(mallory.id),
    });
    expect(other.status).toBe(404);
    const legacy = await invoke(legacyGetHandler, { query: { id: aliceOwn.id } });
    expect(legacy.status).toBe(404);
  });

  it('returns the collaboration to a member', async () => {
    const res = await invoke(getHandler, { query: { id: shared.id }, headers: await bearerHeaders(bob.id) });
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(shared.id);
  });
});

describe('share and revoke', () => {
  it('lets the owner create and revoke a share link', async () => {
    const headers = await bearerHeaders(alice.id, ['collab:share']);
    const created = await invoke(shareHandler, { method: 'POST', query: { id: shared.id }, headers });
    expect(created.status).toBe(200);
    expect(created.body.data.shareToken).toBeTruthy();

    const revoked = await invoke(shareHandler, { method: 'DELETE', query: { id: shared.id }, headers });
    expect(revoked.status).toBe(200);
  });

  it('forbids a member who is not the owner', async () => {
    const headers = await bearerHeaders(bob.id);
    const post = await invoke(shareHandler, { method: 'POST', query: { id: shared.id }, headers });
    expect(post.status).toBe(403);
    const del = await invoke(shareHandler, { method: 'DELETE', query: { id: shared.id }, headers });
    expect(del.status).toBe(403);
  });

  it('hides the collaboration from non-members and anonymous callers', async () => {
    const other = await invoke(shareHandler, {
      method: 'POST',
      query: { id: aliceOwn.id },
      headers: await bearerHeaders(mallory.id),
    });
    expect(other.status).toBe(404);
    const anon = await invoke(legacyShareHandler, { method: 'POST', query: { id: aliceOwn.id } });
    expect(anon.status).toBe(401);
  });

  it('requires the collab:share scope', async () => {
    const res = await invoke(shareHandler, {
      method: 'POST',
      query: { id: aliceOwn.id },
      headers: await bearerHeaders(alice.id, ['collab:read', 'collab:write']),
    });
    expect(res.status).toBe(403);
  });

  it('rejects cookie-authenticated writes from another origin', async () => {
    const res = await invoke(shareHandler, {
      method: 'POST',
      query: { id: aliceOwn.id },
      headers: { ...sessionHeaders(alice.id), origin: 'https://evil.example' },
    });
    expect(res.status).toBe(401);
  });
});
