import { beforeAll, describe, expect, it } from 'vitest';
import mcpHandler from '@/pages/api/mcp';
import { invoke } from '../helpers/http';
import { bearerHeaders, makeCollaboration, makeUser } from '../helpers/fixtures';
import { createApiKey } from '@/db/auth';
import { getCollaborationById } from '@/db/collaboration';
import type { User } from '@/db/user';
import type { Collaboration } from '@/data/collaboration';

let requestId = 0;
function rpc(name: string, args: Record<string, unknown> = {}) {
  return { jsonrpc: '2.0', id: ++requestId, method: 'tools/call', params: { name, arguments: args } };
}

let owner: User;
let member: User;
let stranger: User;
let shared: Collaboration;
let ownerOnly: Collaboration;

beforeAll(async () => {
  owner = await makeUser('owner-mcp');
  member = await makeUser('member-mcp');
  stranger = await makeUser('stranger-mcp');
  shared = await makeCollaboration(owner, { participants: ['member-mcp'] });
  ownerOnly = await makeCollaboration(owner);
});

describe('POST /api/mcp', () => {
  it('rejects requests without credentials, including tools/list', async () => {
    const list = await invoke(mcpHandler, { method: 'POST', body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } });
    expect(list.status).toBe(401);
    const call = await invoke(mcpHandler, { method: 'POST', body: rpc('listCollaborations') });
    expect(call.status).toBe(401);
  });

  it('reports the security level through whoami', async () => {
    const res = await invoke(mcpHandler, {
      method: 'POST',
      headers: await bearerHeaders(member.id, ['user:read']),
      body: rpc('whoami'),
    });
    expect(res.status).toBe(200);
    const data = res.body.result.content.data;
    expect(data.securityLevel).toBeGreaterThanOrEqual(1);
    expect(data.user.id).toBe(member.id);
    expect(data.scopes).toEqual(['user:read']);
  });

  it("lists only the caller's collaborations", async () => {
    const res = await invoke(mcpHandler, {
      method: 'POST',
      headers: await bearerHeaders(member.id, ['collab:read']),
      body: rpc('listCollaborations'),
    });
    expect(res.status).toBe(200);
    expect(res.body.result.content.data.map((c: Collaboration) => c.id)).toEqual([shared.id]);
  });

  it('hides other collaborations from getCollaboration', async () => {
    const res = await invoke(mcpHandler, {
      method: 'POST',
      headers: await bearerHeaders(stranger.id),
      body: rpc('getCollaboration', { id: ownerOnly.id }),
    });
    expect(res.status).toBe(200);
    expect(res.body.result.content.success).toBe(false);
  });

  it('enforces scopes per tool', async () => {
    const res = await invoke(mcpHandler, {
      method: 'POST',
      headers: await bearerHeaders(owner.id, ['collab:read']),
      body: rpc('deleteCollaboration', { id: ownerOnly.id }),
    });
    expect(res.status).toBe(403);
  });

  it('only lets the owner delete', async () => {
    const byMember = await invoke(mcpHandler, {
      method: 'POST',
      headers: await bearerHeaders(member.id),
      body: rpc('deleteCollaboration', { id: shared.id }),
    });
    expect(byMember.status).toBe(403);
    expect(await getCollaborationById(shared.id)).not.toBeNull();

    const byOwner = await invoke(mcpHandler, {
      method: 'POST',
      headers: await bearerHeaders(owner.id),
      body: rpc('deleteCollaboration', { id: ownerOnly.id }),
    });
    expect(byOwner.status).toBe(200);
    expect(await getCollaborationById(ownerOnly.id)).toBeNull();
  });

  it('sets the owner from the caller on create, ignoring createdByUsername', async () => {
    const res = await invoke(mcpHandler, {
      method: 'POST',
      headers: await bearerHeaders(stranger.id),
      body: rpc('createCollaboration', {
        title: 'Made by stranger',
        templateId: 'project',
        templateName: 'Project',
        createdByUsername: 'owner-mcp',
      }),
    });
    expect(res.status).toBe(200);
    const created = res.body.result.content.data as Collaboration;
    expect(created.ownerUserId).toBe(stranger.id);
    expect(created.participants).not.toContain('owner-mcp');
  });

  it('accepts user API keys with legacy tool-name scopes', async () => {
    const { rawKey } = await createApiKey(member.id, 'old key', ['listCollaborations']);
    const res = await invoke(mcpHandler, {
      method: 'POST',
      headers: { authorization: `Bearer ${rawKey}` },
      body: rpc('listCollaborations'),
    });
    expect(res.status).toBe(200);
    expect(res.body.result.content.data.map((c: Collaboration) => c.id)).toEqual([shared.id]);
  });

  it('denies collaboration tools to the shared MCP_API_KEY', async () => {
    const res = await invoke(mcpHandler, {
      method: 'POST',
      headers: { 'x-mcp-api-key': 'legacy-test-key' },
      body: rpc('listCollaborations'),
    });
    expect(res.status).toBe(403);
  });
});
