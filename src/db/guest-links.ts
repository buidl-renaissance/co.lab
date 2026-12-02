import { randomBytes } from 'crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { db } from '@/db/drizzle';
import { collaborations, guestLinks, savedLinks } from '@/db/schema';
import {
  directLinkUrl,
  guestLinkExpiry,
  guestLinkStatus,
  guestLinkUrl,
  toPublicCollaborationView,
  type GuestLinkDurationDays,
  type PublicCollaborationView,
} from '@/lib/guest-links';

function newToken(): string {
  return randomBytes(32).toString('base64url');
}

export type CollaborationAccess = {
  id: string;
  title: string;
  description: string | null;
  summary: string | null;
  status: string;
  template: unknown;
  coverImageUrl: string | null;
  createdByUserId: string | null;
  collaboratorIds: string | null;
  participants: string[];
};

export async function getCollaborationAccess(id: string): Promise<CollaborationAccess | null> {
  const rows = await db
    .select({
      id: collaborations.id,
      title: collaborations.title,
      description: collaborations.description,
      summary: collaborations.summary,
      status: collaborations.status,
      template: collaborations.template,
      coverImageUrl: collaborations.coverImageUrl,
      createdByUserId: collaborations.createdByUserId,
      collaboratorIds: collaborations.collaboratorIds,
      participants: collaborations.participants,
    })
    .from(collaborations)
    .where(eq(collaborations.id, id))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    ...row,
    participants: Array.isArray(row.participants) ? (row.participants as string[]) : [],
  };
}

export type GuestLinkRecord = {
  id: string;
  url: string;
  days: number;
  expiresAt: string;
  createdAt: string;
  savedEmails: string[];
};

export async function createGuestLink(input: {
  collaborationId: string;
  days: GuestLinkDurationDays;
  createdByUserId: string;
  now?: number;
}): Promise<GuestLinkRecord> {
  const now = input.now ?? Date.now();
  const id = uuidv4();
  const token = newToken();
  const createdAt = new Date(now);
  const expiresAt = guestLinkExpiry(input.days, now);
  await db.insert(guestLinks).values({
    id,
    collaborationId: input.collaborationId,
    token,
    durationDays: input.days,
    expiresAt,
    createdByUserId: input.createdByUserId,
    createdAt,
  });
  return {
    id,
    url: guestLinkUrl(token),
    days: input.days,
    expiresAt: expiresAt.toISOString(),
    createdAt: createdAt.toISOString(),
    savedEmails: [],
  };
}

export async function listGuestLinks(collaborationId: string): Promise<GuestLinkRecord[]> {
  const links = await db
    .select()
    .from(guestLinks)
    .where(and(eq(guestLinks.collaborationId, collaborationId), isNull(guestLinks.revokedAt)));
  if (links.length === 0) return [];
  const saved = await db
    .select({ guestLinkId: savedLinks.guestLinkId, email: savedLinks.email })
    .from(savedLinks)
    .where(eq(savedLinks.collaborationId, collaborationId));
  const emailsByLink = new Map<string, string[]>();
  for (const row of saved) {
    const list = emailsByLink.get(row.guestLinkId) ?? [];
    list.push(row.email);
    emailsByLink.set(row.guestLinkId, list);
  }
  return links
    .map((link) => ({
      id: link.id,
      url: guestLinkUrl(link.token),
      days: link.durationDays,
      expiresAt: link.expiresAt.toISOString(),
      createdAt: link.createdAt.toISOString(),
      savedEmails: emailsByLink.get(link.id) ?? [],
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function revokeGuestLink(collaborationId: string, guestLinkId: string): Promise<boolean> {
  const now = new Date();
  const updated = await db
    .update(guestLinks)
    .set({ revokedAt: now })
    .where(
      and(
        eq(guestLinks.id, guestLinkId),
        eq(guestLinks.collaborationId, collaborationId),
        isNull(guestLinks.revokedAt)
      )
    )
    .returning({ id: guestLinks.id });
  return updated.length > 0;
}

type GuestRow = typeof guestLinks.$inferSelect;

async function collaborationView(collaborationId: string): Promise<PublicCollaborationView | null> {
  const access = await getCollaborationAccess(collaborationId);
  if (!access) return null;
  return toPublicCollaborationView(access);
}

export type GuestVisit =
  | { kind: 'missing' }
  | { kind: 'revoked' }
  | { kind: 'expired'; expiresAt: string; title: string }
  | { kind: 'open'; expiresAt: string; collaboration: PublicCollaborationView };

export async function visitGuestLink(token: string, now = Date.now()): Promise<GuestVisit> {
  const rows = await db.select().from(guestLinks).where(eq(guestLinks.token, token)).limit(1);
  const link = rows[0];
  if (!link) return { kind: 'missing' };
  const status = guestLinkStatus(link, now);
  if (status === 'revoked') return { kind: 'revoked' };
  const view = await collaborationView(link.collaborationId);
  if (!view) return { kind: 'missing' };
  if (status === 'expired') {
    return { kind: 'expired', expiresAt: link.expiresAt.toISOString(), title: view.title };
  }
  return { kind: 'open', expiresAt: link.expiresAt.toISOString(), collaboration: view };
}

export type SaveGuestEmailResult =
  | { ok: true; directUrl: string; email: string; alreadySaved: boolean }
  | { ok: false; status: 404 | 410; error: string };

async function findSaved(guestLinkId: string, email: string) {
  const rows = await db
    .select()
    .from(savedLinks)
    .where(and(eq(savedLinks.guestLinkId, guestLinkId), eq(savedLinks.email, email)))
    .limit(1);
  return rows[0] ?? null;
}

export async function saveGuestEmail(token: string, email: string, now = Date.now()): Promise<SaveGuestEmailResult> {
  const rows = await db.select().from(guestLinks).where(eq(guestLinks.token, token)).limit(1);
  const link: GuestRow | undefined = rows[0];
  if (!link || guestLinkStatus(link, now) === 'revoked') {
    return { ok: false, status: 404, error: 'This link is not available.' };
  }
  const existing = await findSaved(link.id, email);
  if (guestLinkStatus(link, now) === 'expired') {
    if (!existing) {
      return {
        ok: false,
        status: 410,
        error: 'This guest link expired before that email was saved. Ask for a new link.',
      };
    }
    return { ok: true, directUrl: directLinkUrl(existing.token), email, alreadySaved: true };
  }
  if (existing) {
    return { ok: true, directUrl: directLinkUrl(existing.token), email, alreadySaved: true };
  }
  const savedToken = newToken();
  await db.insert(savedLinks).values({
    id: uuidv4(),
    guestLinkId: link.id,
    collaborationId: link.collaborationId,
    email,
    token: savedToken,
    createdAt: new Date(now),
  });
  return { ok: true, directUrl: directLinkUrl(savedToken), email, alreadySaved: false };
}

export type DirectVisit =
  | { kind: 'missing' }
  | { kind: 'open'; email: string; collaboration: PublicCollaborationView };

export async function visitDirectLink(token: string, now = Date.now()): Promise<DirectVisit> {
  const rows = await db.select().from(savedLinks).where(eq(savedLinks.token, token)).limit(1);
  const saved = rows[0];
  if (!saved) return { kind: 'missing' };
  const guests = await db.select().from(guestLinks).where(eq(guestLinks.id, saved.guestLinkId)).limit(1);
  const guest = guests[0];
  if (!guest || guestLinkStatus(guest, now) === 'revoked') return { kind: 'missing' };
  const view = await collaborationView(saved.collaborationId);
  if (!view) return { kind: 'missing' };
  return { kind: 'open', email: saved.email, collaboration: view };
}
