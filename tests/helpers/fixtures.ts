import { randomUUID } from 'node:crypto';
import { createCollaboration } from '@/db/collaboration';
import { getOrCreateUserByFid, upsertVerifiedFarcasterUser, type User } from '@/db/user';
import { createAccessToken } from '@/lib/jwt';
import { encodeSession, SESSION_COOKIE } from '@/lib/auth/session';
import type { Collaboration } from '@/data/collaboration';

let fidCounter = 100000;

export async function makeUser(username: string, verified = true): Promise<User> {
  const fid = String(fidCounter++);
  if (verified) {
    return upsertVerifiedFarcasterUser(fid, { username });
  }
  return getOrCreateUserByFid(fid, { fid, username });
}

export function sessionHeaders(userId: string): Record<string, string> {
  return { cookie: `${SESSION_COOKIE}=${encodeSession(userId)}` };
}

export async function bearerHeaders(userId: string, scopes: string[] = ['*']): Promise<Record<string, string>> {
  return { authorization: `Bearer ${await createAccessToken(userId, scopes)}` };
}

export async function makeCollaboration(
  owner: User,
  overrides: Partial<Collaboration> & { participants?: string[] } = {}
): Promise<Collaboration> {
  return createCollaboration({
    title: overrides.title || `Collab ${randomUUID().slice(0, 8)}`,
    template: 'project',
    answers: {},
    participants: overrides.participants || [],
    status: 'active',
    summary: '',
    ...overrides,
    createdByUsername: owner.username,
    ownerUserId: owner.id,
  } as Parameters<typeof createCollaboration>[0]);
}
