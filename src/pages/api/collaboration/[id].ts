import { NextApiRequest, NextApiResponse } from 'next';
import { updateCollaboration } from '@/db/collaboration';
import { Collaboration } from '@/data/collaboration';
import { resolveCaller } from '@/lib/auth/caller';
import { collaborationIdFrom, loadCollaborationFor, requireCaller } from '@/lib/auth/guards';

type ResponseData = {
  success: boolean;
  data?: Collaboration;
  error?: string;
};

// Sharing goes through the owner-only share endpoint; ownership is never editable.
const PROTECTED_FIELDS = ['id', 'shareToken', 'shareMode', 'ownerUserId', 'createdAt', 'updatedAt'] as const;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ResponseData>
) {
  const id = collaborationIdFrom(req, res);
  if (!id) return;

  if (req.method === 'GET') {
    try {
      const { caller, error } = await resolveCaller(req);
      if (error) {
        return res.status(401).json({ success: false, error });
      }

      const found = await loadCollaborationFor(res, id, caller, 'view');
      if (!found) return;

      return res.status(200).json({
        success: true,
        data: found.collaboration
      });
    } catch (error) {
      console.error('Error fetching collaboration:', error);
      return res.status(500).json({
        success: false,
        error: 'Failed to fetch collaboration'
      });
    }
  }

  if (req.method === 'PUT') {
    try {
      const caller = await requireCaller(req, res, 'collab:write', ['updateCollaboration']);
      if (!caller) return;
      if (!(await loadCollaborationFor(res, id, caller, 'member'))) return;

      const updates = { ...(req.body as Partial<Collaboration>) };
      for (const field of PROTECTED_FIELDS) {
        delete updates[field];
      }
      
      const updatedCollaboration = await updateCollaboration(id, updates);
      
      if (!updatedCollaboration) {
        return res.status(404).json({
          success: false,
          error: 'Collaboration not found'
        });
      }

      return res.status(200).json({
        success: true,
        data: updatedCollaboration
      });
    } catch (error) {
      console.error('Error updating collaboration:', error);
      return res.status(500).json({
        success: false,
        error: 'Failed to update collaboration'
      });
    }
  }

  return res.status(405).json({ success: false, error: 'Method not allowed' });
}
