/**
 * Time-boxed guest links for a collaboration, and the direct links a visitor
 * saves with their email. The guest URL stops working when its window ends.
 * The direct URL does not expire with that window.
 */

export const GUEST_LINK_DURATION_DAYS = [1, 7, 30, 90] as const;

export type GuestLinkDurationDays = (typeof GUEST_LINK_DURATION_DAYS)[number];

export const DEFAULT_GUEST_LINK_DAYS: GuestLinkDurationDays = 7;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type PublicCollaborationView = {
  id: string;
  title: string;
  description: string;
  summary: string;
  status: string;
  templateName: string;
  coverImageUrl: string | null;
};

export function parseGuestLinkDays(input: unknown): GuestLinkDurationDays | null {
  if (input === undefined || input === null || input === '') {
    return DEFAULT_GUEST_LINK_DAYS;
  }
  const days =
    typeof input === 'number'
      ? input
      : typeof input === 'string' && /^\d+$/.test(input.trim())
        ? Number(input.trim())
        : Number.NaN;
  if (!Number.isInteger(days)) return null;
  return (GUEST_LINK_DURATION_DAYS as readonly number[]).includes(days)
    ? (days as GuestLinkDurationDays)
    : null;
}

export function guestLinkExpiry(days: number, now = Date.now()): Date {
  return new Date(now + days * 24 * 60 * 60 * 1000);
}

export function guestLinkStatus(
  link: { expiresAt: Date; revokedAt: Date | null },
  now = Date.now()
): 'open' | 'expired' | 'revoked' {
  if (link.revokedAt) return 'revoked';
  if (link.expiresAt.getTime() <= now) return 'expired';
  return 'open';
}

export function normalizeGuestEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) return null;
  return email;
}

export function appBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || 'https://co.lab.builddetroit.xyz').replace(/\/+$/, '');
}

export function guestLinkUrl(token: string): string {
  return `${appBaseUrl()}/g/${encodeURIComponent(token)}`;
}

export function directLinkUrl(token: string): string {
  return `${appBaseUrl()}/d/${encodeURIComponent(token)}`;
}

function identityMatches(stored: string | null | undefined, userId: string, username?: string | null): boolean {
  if (!stored) return false;
  const value = stored.trim().toLowerCase();
  if (!value) return false;
  if (value === userId.trim().toLowerCase()) return true;
  return Boolean(username && value === username.trim().toLowerCase());
}

function listHas(values: string[] | null | undefined, userId: string, username?: string | null): boolean {
  if (!values?.length) return false;
  return values.some((value) => identityMatches(value, userId, username));
}

function csvHas(csv: string | null | undefined, userId: string, username?: string | null): boolean {
  if (!csv) return false;
  const haystack = `,${csv.toLowerCase()},`;
  const needles = [userId, username].filter((value): value is string => Boolean(value && value.trim()));
  return needles.some((value) => haystack.includes(`,${value.trim().toLowerCase()},`));
}

/** True when this signed-in user may mint or revoke guest links for the collaboration. */
export function userMayCreateGuestLink(input: {
  userId: string;
  username?: string | null;
  scopes: string[];
  createdByUserId: string | null;
  collaboratorIds: string | null;
  participants: string[];
}): boolean {
  const allowed = input.scopes.includes('*') || input.scopes.includes('collab:share');
  if (!allowed || !input.userId.trim()) return false;
  return (
    identityMatches(input.createdByUserId, input.userId, input.username) ||
    csvHas(input.collaboratorIds, input.userId, input.username) ||
    listHas(input.participants, input.userId, input.username)
  );
}

export function toPublicCollaborationView(row: {
  id: string;
  title: string;
  description: string | null;
  summary: string | null;
  status: string;
  template: unknown;
  coverImageUrl: string | null;
}): PublicCollaborationView {
  const template =
    row.template && typeof row.template === 'object'
      ? (row.template as { name?: unknown; id?: unknown })
      : {};
  const templateName =
    typeof template.name === 'string' && template.name.trim()
      ? template.name
      : typeof template.id === 'string' && template.id.trim()
        ? template.id
        : 'Collaboration';
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    summary: row.summary ?? '',
    status: row.status,
    templateName,
    coverImageUrl: row.coverImageUrl,
  };
}
