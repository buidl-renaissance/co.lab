import type { NextApiRequest, NextApiResponse } from 'next';
import { getRenaissanceAuthSession, markRenaissanceAuthConsumed } from '@/db/renaissanceAuth';
import { getUserById } from '@/db/user';
import { RENAISSANCE_COOKIE } from '@/lib/auth/renaissance';
import {
  appendSetCookie,
  cookieAttributes,
  decodeSigned,
  parseCookies,
  setVerifiedSession,
} from '@/lib/auth/session';

interface StatusResponse {
  success: boolean;
  data?: {
    state: 'pending' | 'completed';
    user?: { id: string; fid: string; username: string | null; displayName: string | null; pfpUrl: string | null };
  };
  error?: string;
}

interface RenaissanceCookie {
  token: string;
  exp: number;
}

/** Polled by /link-device. Issues the signed session once the Renaissance app has completed the QR. */
export default async function handler(req: NextApiRequest, res: NextApiResponse<StatusResponse>) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const pending = decodeSigned<RenaissanceCookie>('renaissance', parseCookies(req.headers.cookie)[RENAISSANCE_COOKIE]);
  if (!pending) {
    return res.status(400).json({ success: false, error: 'No sign-in in progress. Start again.' });
  }

  try {
    const session = await getRenaissanceAuthSession(pending.token);
    if (!session || session.expiresAt.getTime() <= Date.now()) {
      appendSetCookie(res, `${RENAISSANCE_COOKIE}=; ${cookieAttributes(0)}`);
      return res.status(400).json({ success: false, error: 'Renaissance sign-in expired. Start again.' });
    }

    if (!session.userId) {
      return res.status(200).json({ success: true, data: { state: 'pending' } });
    }

    const user = await getUserById(session.userId);
    if (!user) {
      return res.status(500).json({ success: false, error: 'Signed-in user was not found' });
    }

    appendSetCookie(res, `${RENAISSANCE_COOKIE}=; ${cookieAttributes(0)}`);
    setVerifiedSession(res, user.id);
    if (!session.consumedAt) {
      await markRenaissanceAuthConsumed(pending.token);
    }

    return res.status(200).json({
      success: true,
      data: {
        state: 'completed',
        user: {
          id: user.id,
          fid: user.fid,
          username: user.username ?? null,
          displayName: user.displayName ?? null,
          pfpUrl: user.pfpUrl ?? null,
        },
      },
    });
  } catch (error) {
    console.error('Error checking Renaissance sign-in:', error);
    return res.status(200).json({ success: true, data: { state: 'pending' } });
  }
}
