import type { NextApiRequest, NextApiResponse } from 'next';
import { getUserById } from '@/db/user';
import {
  createGuestLink,
  getCollaborationAccess,
  listGuestLinks,
  revokeGuestLink,
} from '@/db/guest-links';
import { hasScope, validateMcpRequest } from '@/lib/mcp/auth';
import { parseGuestLinkDays, userMayCreateGuestLink } from '@/lib/guest-links';

type ResponseData = {
  success: boolean;
  data?: unknown;
  error?: string;
};

function setCors(res: NextApiResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ResponseData>) {
  setCors(res);
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  const { id } = req.query;
  if (!id || typeof id !== 'string') {
    return res.status(400).json({ success: false, error: 'Missing or invalid collaboration ID' });
  }

  const auth = await validateMcpRequest(req);
  const user = auth.success ? auth.user : undefined;
  if (!user || user.authMethod === 'legacy' || user.userId === 'anonymous' || user.userId === 'legacy') {
    return res.status(401).json({ success: false, error: 'Sign in to manage guest links.' });
  }
  if (!hasScope(user, 'collab:share')) {
    return res.status(403).json({ success: false, error: 'Your sign-in cannot share collaborations.' });
  }

  const collaboration = await getCollaborationAccess(id);
  if (!collaboration) {
    return res.status(404).json({ success: false, error: 'Collaboration not found' });
  }

  const account = await getUserById(user.userId);
  const allowed = userMayCreateGuestLink({
    userId: user.userId,
    username: account?.username,
    scopes: user.scopes,
    createdByUserId: collaboration.createdByUserId,
    collaboratorIds: collaboration.collaboratorIds,
    participants: collaboration.participants,
  });
  if (!allowed) {
    return res.status(403).json({ success: false, error: "You can't manage guest links for this collaboration." });
  }

  if (req.method === 'GET') {
    const links = await listGuestLinks(id);
    return res.status(200).json({ success: true, data: links });
  }

  if (req.method === 'POST') {
    const days = parseGuestLinkDays(req.body?.days);
    if (!days) {
      return res.status(400).json({ success: false, error: 'Choose 1, 7, 30, or 90 days.' });
    }
    const link = await createGuestLink({
      collaborationId: id,
      days,
      createdByUserId: user.userId,
    });
    return res.status(200).json({ success: true, data: link });
  }

  if (req.method === 'DELETE') {
    const guestLinkId = typeof req.body?.id === 'string' ? req.body.id : '';
    if (!guestLinkId) {
      return res.status(400).json({ success: false, error: 'Missing guest link id.' });
    }
    const revoked = await revokeGuestLink(id, guestLinkId);
    if (!revoked) {
      return res.status(404).json({ success: false, error: 'Guest link not found.' });
    }
    return res.status(200).json({ success: true });
  }

  return res.status(405).json({ success: false, error: 'Method not allowed' });
}
