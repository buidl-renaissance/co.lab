import type { NextApiRequest, NextApiResponse } from 'next';
import { visitGuestLink } from '@/db/guest-links';

type ResponseData = {
  success: boolean;
  data?: unknown;
  error?: string;
};

export default async function handler(req: NextApiRequest, res: NextApiResponse<ResponseData>) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const { token } = req.query;
  if (!token || typeof token !== 'string') {
    return res.status(400).json({ success: false, error: 'Missing guest link.' });
  }

  const visit = await visitGuestLink(token);
  if (visit.kind === 'missing' || visit.kind === 'revoked') {
    return res.status(404).json({ success: false, error: 'This link is not available.' });
  }
  return res.status(200).json({ success: true, data: visit });
}
