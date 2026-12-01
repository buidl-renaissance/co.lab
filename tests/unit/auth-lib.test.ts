import { describe, expect, it } from 'vitest';
import { decodeSession, decodeSigned, encodeSession, encodeSigned } from '@/lib/auth/session';
import { canView, isMember, isOwner, type CollaborationAccessRecord } from '@/lib/auth/access';
import { normalizeRequestedScopes, scopeAllows } from '@/lib/auth/scopes';
import { getAllowedOrigins, isAllowedOrigin } from '@/lib/http/cors';

describe('signed session', () => {
  it('round-trips a user id', () => {
    expect(decodeSession(encodeSession('user-1'))?.uid).toBe('user-1');
  });

  it('rejects tampered, expired, and wrong-purpose values', () => {
    const value = encodeSession('user-1');
    const [payload, signature] = value.split('.');
    const forged = Buffer.from(JSON.stringify({ p: 'session', uid: 'user-2', exp: 9e9 })).toString('base64url');
    expect(decodeSession(`${forged}.${signature}`)).toBeNull();
    expect(decodeSession(`${payload}.x${signature.slice(1)}`)).toBeNull();
    expect(decodeSession('user-1')).toBeNull();
    expect(decodeSession(undefined)).toBeNull();

    const past = Math.floor(Date.now() / 1000) - 2 * 24 * 60 * 60;
    expect(decodeSession(encodeSession('user-1', past))).toBeNull();

    const other = encodeSigned('siwf', { exp: Math.floor(Date.now() / 1000) + 60 });
    expect(decodeSigned('session', other)).toBeNull();
  });
});

describe('collaboration access', () => {
  const base: CollaborationAccessRecord = {
    ownerUserId: 'owner-id',
    createdByUserId: 'alice',
    participants: ['alice', 'bob'],
    collaboratorIds: ',alice,bob,',
    shareMode: 'private',
  };

  it('owner is the ownerUserId, not a username match', () => {
    expect(isOwner(base, { userId: 'owner-id', username: null })).toBe(true);
    expect(isOwner(base, { userId: 'other', username: 'alice' })).toBe(false);
  });

  it('falls back to createdByUserId only with a verified username', () => {
    const legacy = { ...base, ownerUserId: null };
    expect(isOwner(legacy, { userId: 'x', username: 'alice' })).toBe(true);
    expect(isOwner(legacy, { userId: 'x', username: null })).toBe(false);
  });

  it('membership needs a verified username for username-based entries', () => {
    expect(isMember(base, { userId: 'b', username: 'bob' })).toBe(true);
    expect(isMember(base, { userId: 'b', username: null })).toBe(false);
    expect(isMember(base, { userId: 'c', username: 'carol' })).toBe(false);
    expect(isMember(base, null)).toBe(false);
  });

  it('public collaborations are viewable by anyone', () => {
    expect(canView({ ...base, shareMode: 'public' }, null)).toBe(true);
    expect(canView(base, null)).toBe(false);
    expect(canView({ ...base, shareMode: 'link' }, null)).toBe(false);
  });
});

describe('scopes', () => {
  it('defaults to full access and rejects unknown scopes', () => {
    expect(normalizeRequestedScopes(undefined)).toEqual(['*']);
    expect(normalizeRequestedScopes(['collab:read', 'collab:read'])).toEqual(['collab:read']);
    expect(normalizeRequestedScopes(['collab:admin'])).toBeNull();
    expect(normalizeRequestedScopes([])).toBeNull();
    expect(normalizeRequestedScopes('collab:read')).toBeNull();
  });

  it('accepts category scopes, full access, and legacy tool-name aliases', () => {
    expect(scopeAllows(['*'], 'collab:share')).toBe(true);
    expect(scopeAllows(['collab:read'], 'collab:read')).toBe(true);
    expect(scopeAllows(['collab:read'], 'collab:share')).toBe(false);
    expect(scopeAllows(['listCollaborations'], 'collab:read', ['listCollaborations'])).toBe(true);
  });
});

describe('CORS allowlist', () => {
  it('allows the app origin and rejects others', () => {
    expect(getAllowedOrigins()).toContain('https://co.lab.test');
    expect(isAllowedOrigin('https://co.lab.test')).toBe(true);
    expect(isAllowedOrigin('https://evil.example')).toBe(false);
    expect(isAllowedOrigin(undefined)).toBe(false);
  });
});
