import { NextApiRequest, NextApiResponse } from 'next';
import { generateShareToken, revokeShareToken } from '@/db/collaboration';
import { applyCors } from '@/lib/http/cors';
import { collaborationIdFrom, loadCollaborationFor, requireCaller } from '@/lib/auth/guards';

type ResponseData = {
  success: boolean;
  data?: {
    shareToken: string;
    shareUrl: string;
  };
  error?: string;
};

/** POST creates a share link, DELETE revokes it. Owner only; requires the `collab:share` scope. */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ResponseData>
) {
  if (applyCors(req, res, { methods: ['POST', 'DELETE'] })) return;

  if (req.method !== 'POST' && req.method !== 'DELETE') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const id = collaborationIdFrom(req, res);
  if (!id) return;

  const caller = await requireCaller(req, res, 'collab:share');
  if (!caller) return;

  const found = await loadCollaborationFor(res, id, caller, 'owner');
  if (!found) return;

  if (req.method === 'POST') {
    try {
      const result = await generateShareToken(id);
      
      if (!result) {
        return res.status(500).json({
          success: false,
          error: 'Failed to generate share token',
        });
      }

      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      console.error('Error generating share token:', error);
      return res.status(500).json({
        success: false,
        error: 'Failed to generate share token',
      });
    }
  }

  try {
    const revoked = await revokeShareToken(id);
    
    if (!revoked) {
      return res.status(500).json({
        success: false,
        error: 'Failed to revoke share token',
      });
    }

    return res.status(200).json({
      success: true,
    });
  } catch (error) {
    console.error('Error revoking share token:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to revoke share token',
    });
  }
}
