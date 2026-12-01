import { randomBytes } from 'crypto';
import type { NextApiRequest, NextApiResponse } from 'next';
import { createRenaissanceAuthSession } from '@/db/renaissanceAuth';
import {
  RENAISSANCE_COOKIE,
  RENAISSANCE_TTL_SECONDS,
  renaissanceAuthUrl,
  renaissanceCallbackUrl,
} from '@/lib/auth/renaissance';
import { appendSetCookie, cookieAttributes, encodeSigned } from '@/lib/auth/session';

interface StartResponse {
  success: boolean;
  data?: { url: string; expiresIn: number };
  error?: string;
}

/**
 * Starts a Renaissance app sign-in for /link-device. The browser holds a signed cookie bound to the
 * session token; the app later POSTs the wallet signature to /api/auth/renaissance/complete.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<StartResponse>) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  try {
    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + RENAISSANCE_TTL_SECONDS * 1000);
    await createRenaissanceAuthSession(token, expiresAt);

    const exp = Math.floor(expiresAt.getTime() / 1000);
    const value = encodeSigned('renaissance', { token, exp });
    appendSetCookie(res, `${RENAISSANCE_COOKIE}=${value}; ${cookieAttributes(RENAISSANCE_TTL_SECONDS)}`);

    return res.status(200).json({
      success: true,
      data: {
        url: renaissanceAuthUrl(token, renaissanceCallbackUrl()),
        expiresIn: RENAISSANCE_TTL_SECONDS,
      },
    });
  } catch (error) {
    console.error('Error starting Renaissance sign-in:', error);
    return res.status(500).json({ success: false, error: 'Could not start Renaissance sign-in' });
  }
}
