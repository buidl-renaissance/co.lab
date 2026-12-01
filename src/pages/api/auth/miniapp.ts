import type { NextApiRequest, NextApiResponse } from 'next';
import { getOrCreateUserByFid, getUserByFid, upsertVerifiedFarcasterUser, type User } from '@/db/user';
import { lookupFarcasterProfile, verifyQuickAuthToken } from '@/lib/auth/farcaster';
import { setVerifiedSession } from '@/lib/auth/session';

/**
 * Authenticate user from Farcaster Mini App SDK context.
 *
 * With a Quick Auth token (`sdk.quickAuth.getToken()`) the fid is verified, the username is taken
 * from a trusted lookup, and a signed session is issued. Without one, the context is only used to
 * show who is signed in: no session is issued and an existing user's username is never changed.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { fid, username, displayName, pfpUrl, quickAuthToken } = req.body as {
      fid?: string;
      username?: string;
      displayName?: string;
      pfpUrl?: string;
      quickAuthToken?: string;
    };

    const bearer = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice('Bearer '.length).trim()
      : undefined;
    const token = quickAuthToken || bearer;

    let user: User;
    let verified = false;

    if (token) {
      const verifiedFid = await verifyQuickAuthToken(token);
      if (!verifiedFid) {
        return res.status(401).json({ error: 'Invalid Quick Auth token' });
      }
      if (fid && String(fid) !== verifiedFid) {
        return res.status(401).json({ error: 'fid does not match the Quick Auth token' });
      }

      const profile = await lookupFarcasterProfile(verifiedFid);
      user = await upsertVerifiedFarcasterUser(verifiedFid, {
        username: profile.username,
        displayName: profile.displayName || displayName || undefined,
        pfpUrl: profile.pfpUrl || pfpUrl || undefined,
      });
      setVerifiedSession(res, user.id);
      verified = true;
    } else {
      if (!fid) {
        return res.status(400).json({ error: 'fid is required' });
      }

      const existing = await getUserByFid(String(fid));
      user = existing ?? await getOrCreateUserByFid(String(fid), {
        fid: String(fid),
        username: username || undefined,
        displayName: displayName || undefined,
        pfpUrl: pfpUrl || undefined,
      });
    }

    return res.status(200).json({
      success: true,
      verified,
      user: {
        id: user.id,
        fid: user.fid,
        username: user.username,
        displayName: user.displayName,
        pfpUrl: user.pfpUrl,
      },
    });
  } catch (error) {
    console.error('Error authenticating mini app user:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
