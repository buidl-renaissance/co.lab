import type { NextApiRequest, NextApiResponse } from 'next';
import type { Collaboration } from '@/data/collaboration';
import { getCollaborationWithAccess } from '@/db/collaboration';
import { canView, isMember, isOwner, type CollaborationAccessRecord } from './access';
import { resolveCaller, type Caller } from './caller';
import { scopeAllows, type Scope } from './scopes';

type ErrorBody = { success: false; error: string };

/** Sends 401/403 and returns null unless the request carries a caller holding `scope`. */
export async function requireCaller(
  req: NextApiRequest,
  res: NextApiResponse,
  scope: Scope,
  toolAliases: string[] = []
): Promise<Caller | null> {
  const { caller, error } = await resolveCaller(req);
  if (!caller) {
    res.status(401).json({ success: false, error: error || 'Authentication required' } satisfies ErrorBody);
    return null;
  }
  if (!scopeAllows(caller.scopes, scope, toolAliases)) {
    res.status(403).json({ success: false, error: `Missing scope '${scope}'` } satisfies ErrorBody);
    return null;
  }
  return caller;
}

export type CollaborationAccessLevel = 'view' | 'member' | 'owner';

/**
 * Loads a collaboration the caller may act on. Callers who can't see it get 404 so IDs can't be
 * probed; members who lack the owner role get 403.
 */
export async function loadCollaborationFor(
  res: NextApiResponse,
  id: string,
  caller: Caller | null,
  level: CollaborationAccessLevel
): Promise<{ collaboration: Collaboration; access: CollaborationAccessRecord } | null> {
  const found = await getCollaborationWithAccess(id);
  const visible = !!found && (level === 'view' ? canView(found.access, caller) : isMember(found.access, caller));
  if (!found || !visible) {
    res.status(404).json({ success: false, error: 'Collaboration not found' } satisfies ErrorBody);
    return null;
  }
  if (level === 'owner' && !isOwner(found.access, caller)) {
    res.status(403).json({ success: false, error: 'Only the collaboration owner can do this' } satisfies ErrorBody);
    return null;
  }
  return found;
}

export function collaborationIdFrom(req: NextApiRequest, res: NextApiResponse): string | null {
  const { id } = req.query;
  if (!id || typeof id !== 'string') {
    res.status(400).json({ success: false, error: 'Missing or invalid collaboration ID' } satisfies ErrorBody);
    return null;
  }
  return id;
}
