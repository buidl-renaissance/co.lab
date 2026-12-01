import { NextApiRequest, NextApiResponse } from 'next';
import { 
  getCollaborationsForPrincipal,
  listCollaborations,
  CollaborationListResult 
} from '@/db/collaboration';
import { Collaboration } from '@/data/collaboration';
import { applyCors } from '@/lib/http/cors';
import { requireCaller } from '@/lib/auth/guards';

type ResponseData = {
  success: boolean;
  data?: Collaboration[] | CollaborationListResult;
  error?: string;
};

/**
 * Lists the caller's own collaborations. Requires a co.lab access token, an API key, or a
 * signed session. The legacy `username` query parameter is ignored.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ResponseData>
) {
  if (applyCors(req, res, { methods: ['GET'] })) return;

  if (req.method === 'GET') {
    const caller = await requireCaller(req, res, 'collab:read', ['listCollaborations']);
    if (!caller) return;

    try {
      const { q, template, status, tag, limit, offset } = req.query;
      
      // If any pagination/filter params are provided, use the new paginated list
      const hasPaginationParams = q || template || status || tag || limit || offset;
      
      if (hasPaginationParams) {
        const parsedLimit = limit ? parseInt(limit as string, 10) : undefined;
        const parsedOffset = offset ? parseInt(offset as string, 10) : undefined;
        const result = await listCollaborations(caller, {
          q: q as string | undefined,
          template: template as string | undefined,
          status: status as string | undefined,
          tag: tag as string | undefined,
          limit: parsedLimit && parsedLimit > 0 ? Math.min(parsedLimit, 100) : undefined,
          offset: parsedOffset && parsedOffset > 0 ? parsedOffset : undefined,
        });
        
        return res.status(200).json({
          success: true,
          data: result,
        });
      }
      
      const collaborations = await getCollaborationsForPrincipal(caller);
      
      return res.status(200).json({
        success: true,
        data: collaborations
      });
    } catch (error) {
      console.error('Error fetching collaborations:', error);
      return res.status(500).json({
        success: false,
        error: 'Failed to fetch collaborations'
      });
    }
  }

  return res.status(405).json({ success: false, error: 'Method not allowed' });
}
