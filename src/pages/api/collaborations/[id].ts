import { NextApiRequest, NextApiResponse } from 'next';
import { Collaboration } from '@/data/collaboration';
import { applyCors } from '@/lib/http/cors';
import { resolveCaller } from '@/lib/auth/caller';
import { collaborationIdFrom, loadCollaborationFor } from '@/lib/auth/guards';
import { scopeAllows } from '@/lib/auth/scopes';

type ResponseData = {
  success: boolean;
  data?: Collaboration;
  error?: string;
};

/** Members can read any collaboration; anyone can read one whose shareMode is `public`. */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ResponseData>
) {
  if (applyCors(req, res, { methods: ['GET'] })) return;

  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const id = collaborationIdFrom(req, res);
  if (!id) return;

  try {
    const { caller, error } = await resolveCaller(req);
    if (error) {
      return res.status(401).json({ success: false, error });
    }
    const reader = caller && scopeAllows(caller.scopes, 'collab:read', ['getCollaboration']) ? caller : null;

    const found = await loadCollaborationFor(res, id, reader, 'view');
    if (!found) return;

    return res.status(200).json({
      success: true,
      data: found.collaboration,
    });
  } catch (error) {
    console.error('Error fetching collaboration:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to fetch collaboration',
    });
  }
}
