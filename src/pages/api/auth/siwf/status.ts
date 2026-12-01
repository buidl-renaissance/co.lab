import type { NextApiRequest, NextApiResponse } from 'next';
import { upsertVerifiedFarcasterUser } from '@/db/user';
import { lookupFarcasterProfile, verifySiwfMessage } from '@/lib/auth/farcaster';
import {
  appendSetCookie,
  cookieAttributes,
  decodeSigned,
  parseCookies,
  setVerifiedSession,
} from '@/lib/auth/session';
import { getSiwfChannelStatus, nonceFromSiweMessage, SIWF_COOKIE } from '@/lib/auth/siwf';

interface StatusResponse {
  success: boolean;
  data?: {
    state: 'pending' | 'completed';
    user?: { id: string; fid: string; username: string | null; displayName: string | null; pfpUrl: string | null };
  };
  error?: string;
}

interface SiwfCookie {
  channelToken: string;
  nonce: string;
  exp: number;
}

/** Polled by the sign-in UI. On completion the signature is verified and a signed session is issued. */
export default async function handler(req: NextApiRequest, res: NextApiResponse<StatusResponse>) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const pending = decodeSigned<SiwfCookie>('siwf', parseCookies(req.headers.cookie)[SIWF_COOKIE]);
  if (!pending) {
    return res.status(400).json({ success: false, error: 'No sign-in in progress. Start again.' });
  }

  let status;
  try {
    status = await getSiwfChannelStatus(pending.channelToken);
  } catch (error) {
    console.warn('Farcaster relay status unavailable, will retry:', error);
    return res.status(200).json({ success: true, data: { state: 'pending' } });
  }

  try {
    if (status.state === 'pending' || !status.message || !status.signature) {
      return res.status(200).json({ success: true, data: { state: 'pending' } });
    }

    appendSetCookie(res, `${SIWF_COOKIE}=; ${cookieAttributes(0)}`);

    if (nonceFromSiweMessage(status.message) !== pending.nonce) {
      return res.status(401).json({ success: false, error: 'Sign-in did not match this request' });
    }

    const fid = await verifySiwfMessage(status.message, status.signature);
    if (!fid) {
      return res.status(401).json({ success: false, error: 'Farcaster signature could not be verified' });
    }

    const profile = await lookupFarcasterProfile(fid);
    const user = await upsertVerifiedFarcasterUser(fid, profile);
    setVerifiedSession(res, user.id);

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
    console.error('Error completing Farcaster sign-in:', error);
    return res.status(200).json({ success: true, data: { state: 'pending' } });
  }
}
