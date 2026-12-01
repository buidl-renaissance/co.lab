import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_GUEST_LINK_DAYS,
  directLinkUrl,
  guestLinkExpiry,
  guestLinkStatus,
  guestLinkUrl,
  normalizeGuestEmail,
  parseGuestLinkDays,
  toPublicCollaborationView,
  userMayCreateGuestLink,
} from './guest-links.ts';

const owner = {
  userId: 'user-1',
  username: 'ada',
  scopes: ['collab:share'],
  createdByUserId: 'ada',
  collaboratorIds: ',ada,grace,',
  participants: ['ada'],
};

describe('guest link durations', () => {
  it('defaults to seven days', () => {
    assert.equal(parseGuestLinkDays(undefined), DEFAULT_GUEST_LINK_DAYS);
    assert.equal(parseGuestLinkDays(null), 7);
    assert.equal(parseGuestLinkDays(''), 7);
  });

  it('accepts the offered windows', () => {
    for (const days of [1, 7, 30, 90, '1', '30']) {
      assert.equal(parseGuestLinkDays(days), Number(days));
    }
  });

  it('rejects any other window', () => {
    for (const days of [0, 2, 14, 365, 7.5, 'seven', true]) {
      assert.equal(parseGuestLinkDays(days), null);
    }
  });

  it('sets expiry from the chosen window', () => {
    const now = Date.parse('2026-12-01T19:00:00.000Z');
    assert.equal(guestLinkExpiry(7, now).toISOString(), '2026-12-08T19:00:00.000Z');
    assert.equal(guestLinkExpiry(1, now).toISOString(), '2026-12-02T19:00:00.000Z');
  });
});

describe('guest link status', () => {
  const expiresAt = new Date('2026-12-08T19:00:00.000Z');

  it('is open inside the window', () => {
    assert.equal(guestLinkStatus({ expiresAt, revokedAt: null }, expiresAt.getTime() - 1), 'open');
  });

  it('expires at the end of the window', () => {
    assert.equal(guestLinkStatus({ expiresAt, revokedAt: null }, expiresAt.getTime()), 'expired');
  });

  it('is revoked even before the window ends', () => {
    assert.equal(
      guestLinkStatus({ expiresAt, revokedAt: new Date('2026-12-02T00:00:00.000Z') }, expiresAt.getTime() - 1),
      'revoked'
    );
  });
});

describe('saved email', () => {
  it('normalizes a usable email', () => {
    assert.equal(normalizeGuestEmail('  Ada@Example.com '), 'ada@example.com');
  });

  it('rejects a missing or malformed email', () => {
    assert.equal(normalizeGuestEmail('ada'), null);
    assert.equal(normalizeGuestEmail(''), null);
    assert.equal(normalizeGuestEmail(7), null);
  });
});

describe('who can create a guest link', () => {
  it('allows the owner, a collaborator, and a participant with share scope', () => {
    assert.equal(userMayCreateGuestLink(owner), true);
    assert.equal(userMayCreateGuestLink({ ...owner, userId: 'user-2', username: 'grace', createdByUserId: 'someone' }), true);
    assert.equal(
      userMayCreateGuestLink({
        ...owner,
        userId: 'user-3',
        username: 'lin',
        createdByUserId: 'other',
        collaboratorIds: '',
        participants: ['Lin'],
      }),
      true
    );
  });

  it('refuses a signed-in stranger and a user without share scope', () => {
    assert.equal(userMayCreateGuestLink({ ...owner, userId: 'user-9', username: 'eve', createdByUserId: 'ada' }), false);
    assert.equal(userMayCreateGuestLink({ ...owner, scopes: ['collab:read'] }), false);
    assert.equal(userMayCreateGuestLink({ ...owner, scopes: [] }), false);
  });

  it('allows a wildcard scope when the user is on the collaboration', () => {
    assert.equal(userMayCreateGuestLink({ ...owner, scopes: ['*'] }), true);
  });
});

describe('public view', () => {
  it('keeps the visitor fields and drops everything else', () => {
    const view = toPublicCollaborationView({
      id: 'c1',
      title: 'Summer Fest',
      description: null,
      summary: 'A plan',
      status: 'active',
      template: { id: 'event', name: 'Event' },
      coverImageUrl: null,
    });
    assert.deepEqual(view, {
      id: 'c1',
      title: 'Summer Fest',
      description: '',
      summary: 'A plan',
      status: 'active',
      templateName: 'Event',
      coverImageUrl: null,
    });
    assert.equal('shareToken' in view, false);
  });
});

describe('link urls', () => {
  it('uses the co.lab host', () => {
    const previous = process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.NEXT_PUBLIC_APP_URL;
    try {
      assert.equal(guestLinkUrl('abc'), 'https://co.lab.builddetroit.xyz/g/abc');
      assert.equal(directLinkUrl('xyz'), 'https://co.lab.builddetroit.xyz/d/xyz');
    } finally {
      if (previous === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
      else process.env.NEXT_PUBLIC_APP_URL = previous;
    }
  });
});
