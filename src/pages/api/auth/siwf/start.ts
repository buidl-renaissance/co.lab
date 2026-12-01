import type { NextApiRequest, NextApiResponse } from 'next';
import { appendSetCookie, cookieAttributes, encodeSigned } from '@/lib/auth/session';
import { createSiwfChannel, SIWF_COOKIE, SIWF_TTL_SECONDS } from '@/lib/auth/siwf';
import { getAuthDomain } from '@/lib/auth/farcaster';

interface StartResponse {
  success: boolean;
  data?: { url: string; expiresIn: number };
  error?: string;
}

/**
 * Begins Sign In With Farcaster for browsers outside the mini app (e.g. /link-device opened from
 * Drifter). The relay channel is bound to this browser through a signed, HttpOnly cookie.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<StartResponse>) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  try {
    const channel = await createSiwfChannel(`https://${getAuthDomain()}/link-device`);
    const exp = Math.floor(Date.now() / 1000) + SIWF_TTL_SECONDS;
    const value = encodeSigned('siwf', { channelToken: channel.channelToken, nonce: channel.nonce, exp });
    appendSetCookie(res, `${SIWF_COOKIE}=${value}; ${cookieAttributes(SIWF_TTL_SECONDS)}`);

    return res.status(200).json({ success: true, data: { url: channel.url, expiresIn: SIWF_TTL_SECONDS } });
  } catch (error) {
    console.error('Error starting Farcaster sign-in:', error);
    return res.status(502).json({ success: false, error: 'Could not start Farcaster sign-in' });
  }
}
