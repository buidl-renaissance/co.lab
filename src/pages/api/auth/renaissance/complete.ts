import type { NextApiRequest, NextApiResponse } from 'next';
import { completeRenaissanceAuthSession, getRenaissanceAuthSession } from '@/db/renaissanceAuth';
import {
  lookupPeopleUserByAddress,
  recoverSessionAddress,
  upsertVerifiedRenaissanceUser,
} from '@/lib/auth/renaissance';
import { applyCors } from '@/lib/http/cors';

interface CompleteResponse {
  success: boolean;
  error?: string;
  message?: string;
  user?: { id: string; username: string | null };
}

/**
 * Called by the Renaissance app after it signs `Authenticate session: {token}`.
 * Proves wallet ownership, looks up the People identity, and marks the pending session complete.
 * Does not set a browser cookie — /api/auth/renaissance/status does that for the originating tab.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<CompleteResponse>) {
  if (applyCors(req, res, { methods: ['POST'], public: true })) return;

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  try {
    const { token, signature, publicAddress } = (req.body || {}) as {
      token?: string;
      signature?: string;
      publicAddress?: string;
    };

    if (!token || typeof token !== 'string') {
      return res.status(400).json({ success: false, error: 'Token is required' });
    }
    if (!signature || typeof signature !== 'string') {
      return res.status(400).json({ success: false, error: 'Signature is required' });
    }
    if (!publicAddress || typeof publicAddress !== 'string') {
      return res.status(400).json({ success: false, error: 'Public address is required' });
    }

    const pending = await getRenaissanceAuthSession(token);
    if (!pending || pending.expiresAt.getTime() <= Date.now()) {
      return res.status(404).json({ success: false, error: 'Session not found or expired' });
    }

    const recovered = recoverSessionAddress(token, signature);
    if (!recovered || recovered.toLowerCase() !== publicAddress.toLowerCase()) {
      return res.status(401).json({ success: false, error: 'Invalid signature' });
    }

    const people = await lookupPeopleUserByAddress(recovered);
    if (!people) {
      return res.status(404).json({
        success: false,
        error: 'No Renaissance account for this wallet. Create one in the Renaissance app.',
      });
    }
    if (people.status === 'banned') {
      return res.status(403).json({ success: false, error: 'This account cannot sign in' });
    }

    const user = await upsertVerifiedRenaissanceUser(people);
    const completed = await completeRenaissanceAuthSession(token, user.id);
    if (!completed) {
      return res.status(409).json({ success: false, error: 'Session could not be completed' });
    }

    return res.status(200).json({
      success: true,
      message: 'Session authenticated successfully',
      user: { id: user.id, username: user.username ?? null },
    });
  } catch (error) {
    console.error('Error completing Renaissance sign-in:', error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
