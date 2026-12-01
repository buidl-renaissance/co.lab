import type { NextApiRequest, NextApiResponse } from 'next';
import { registerPublicKey, getPublicKeyByValue } from '@/db/auth';
import { isValidPublicKey } from '@/lib/ed25519';
import { resolveCaller } from '@/lib/auth/caller';

interface RegisterKeyRequest {
  /** Deprecated. The key is always registered to the signed-in user; a different value is rejected. */
  userId?: string;
  publicKey: string;
  label: string;
}

interface RegisterKeyResponse {
  success: boolean;
  data?: {
    id: string;
    publicKey: string;
    label: string;
    createdAt: string;
  };
  error?: string;
}

const MAX_LABEL_LENGTH = 100;

/**
 * Registers a device key for the signed-in user. Only a signed co.lab web session (issued after
 * Renaissance or Farcaster verification, e.g. on /link-device) is accepted, so a short-lived access token or API
 * key can't be turned into a permanent device credential.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<RegisterKeyResponse>
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const { caller, error } = await resolveCaller(req);
  if (!caller || caller.method !== 'session') {
    return res.status(401).json({
      success: false,
      error: error || 'Sign in to co.lab to register a device key',
    });
  }

  try {
    const { userId, publicKey, label } = (req.body || {}) as RegisterKeyRequest;

    if (userId !== undefined && userId !== caller.userId) {
      return res.status(403).json({
        success: false,
        error: 'Keys can only be registered for the signed-in user',
      });
    }

    if (!publicKey || !label || typeof label !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: publicKey, label',
      });
    }

    if (!isValidPublicKey(publicKey)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid public key format. Must be a 64-character hex string (32 bytes Ed25519 public key)',
      });
    }

    const normalizedKey = publicKey.startsWith('0x') ? publicKey.slice(2).toLowerCase() : publicKey.toLowerCase();

    const existingKey = await getPublicKeyByValue(normalizedKey);
    if (existingKey) {
      if (existingKey.userId === caller.userId) {
        return res.status(200).json({
          success: true,
          data: {
            id: existingKey.id,
            publicKey: existingKey.publicKey,
            label: existingKey.label,
            createdAt: existingKey.createdAt.toISOString(),
          },
        });
      }
      return res.status(409).json({
        success: false,
        error: 'Public key already registered',
      });
    }

    const userPublicKey = await registerPublicKey(caller.userId, normalizedKey, label.trim().slice(0, MAX_LABEL_LENGTH));

    return res.status(201).json({
      success: true,
      data: {
        id: userPublicKey.id,
        publicKey: userPublicKey.publicKey,
        label: userPublicKey.label,
        createdAt: userPublicKey.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Error registering public key:', error);
    return res.status(500).json({
      success: false,
      error: 'Internal server error',
    });
  }
}
