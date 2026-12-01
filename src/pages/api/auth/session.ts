import type { NextApiRequest, NextApiResponse } from 'next';
import { getUserById } from '@/db/user';
import { appendSetCookie, clearedSessionCookie, readSession } from '@/lib/auth/session';

interface SessionResponse {
  success: boolean;
  data?: {
    user: { id: string; fid: string; username: string | null; displayName: string | null; pfpUrl: string | null } | null;
  };
  error?: string;
}

/** GET returns the user behind the signed session cookie (or null); DELETE signs out. */
export default async function handler(req: NextApiRequest, res: NextApiResponse<SessionResponse>) {
  if (req.method === 'DELETE') {
    appendSetCookie(res, clearedSessionCookie());
    return res.status(200).json({ success: true, data: { user: null } });
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const session = readSession(req);
  const user = session ? await getUserById(session.uid) : null;
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    success: true,
    data: {
      user: user
        ? {
            id: user.id,
            fid: user.fid,
            username: user.username ?? null,
            displayName: user.displayName ?? null,
            pfpUrl: user.pfpUrl ?? null,
          }
        : null,
    },
  });
}
