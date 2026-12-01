/**
 * Collaboration access rules until `collaboration_members` exists (integration plan phase 2).
 * Membership is still derived from usernames in `participants` / `collaboratorIds`, so a
 * username counts only once it has been verified for the caller.
 */

export interface Principal {
  userId: string;
  /** Verified Farcaster username, or null when the stored username isn't trusted. */
  username: string | null;
}

export interface CollaborationAccessRecord {
  ownerUserId: string | null;
  /** Holds a username (or occasionally a user id) for rows created before `ownerUserId`. */
  createdByUserId: string | null;
  participants: string[];
  collaboratorIds: string | null;
  shareMode: 'private' | 'link' | 'public' | null;
}

export type CollaborationRole = 'owner' | 'collaborator';

export function isOwner(record: CollaborationAccessRecord, principal: Principal | null): boolean {
  if (!principal) return false;
  if (record.ownerUserId) return record.ownerUserId === principal.userId;
  if (!record.createdByUserId) return false;
  return (
    record.createdByUserId === principal.userId ||
    (!!principal.username && record.createdByUserId === principal.username)
  );
}

export function isMember(record: CollaborationAccessRecord, principal: Principal | null): boolean {
  if (!principal) return false;
  if (isOwner(record, principal)) return true;
  if (record.participants.includes(principal.userId)) return true;
  const { username } = principal;
  if (!username) return false;
  return (
    record.participants.includes(username) ||
    (record.collaboratorIds || '').split(',').includes(username)
  );
}

export function roleFor(record: CollaborationAccessRecord, principal: Principal | null): CollaborationRole | null {
  if (isOwner(record, principal)) return 'owner';
  if (isMember(record, principal)) return 'collaborator';
  return null;
}

/** Members can read; anyone can read a collaboration published as `public`. */
export function canView(record: CollaborationAccessRecord, principal: Principal | null): boolean {
  return record.shareMode === 'public' || isMember(record, principal);
}
