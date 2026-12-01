import type { NextApiRequest, NextApiResponse } from 'next';
import { saveGuestEmail } from '@/db/guest-links';
import { normalizeGuestEmail } from '@/lib/guest-links';

type ResponseData = {
  success: boolean;
  data?: { directUrl: string; email: string; alreadySaved: boolean };
  error?: string;
};

export default async function handler(req: NextApiRequest, res: NextApiResponse<ResponseData>) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const { token } = req.query;
  if (!token || typeof token !== 'string') {
    return res.status(400).json({ success: false, error: 'Missing guest link.' });
  }

  const email = normalizeGuestEmail(req.body?.email);
  if (!email) {
    return res.status(400).json({ success: false, error: 'Enter a valid email address.' });
  }

  const result = await saveGuestEmail(token, email);
  if (!result.ok) {
    return res.status(result.status).json({ success: false, error: result.error });
  }
  return res.status(200).json({
    success: true,
    data: { directUrl: result.directUrl, email: result.email, alreadySaved: result.alreadySaved },
  });
}
