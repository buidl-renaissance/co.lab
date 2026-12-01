import { createClient } from '@farcaster/quick-auth';
import { getAuthDomain } from './farcaster';

const RELAY_URL = process.env.FARCASTER_RELAY_URL || 'https://relay.farcaster.xyz';
const quickAuth = createClient();

export const SIWF_COOKIE = 'colab_siwf';
export const SIWF_TTL_SECONDS = 10 * 60;

export interface SiwfChannel {
  channelToken: string;
  /** Opens the Farcaster app to approve the sign-in. */
  url: string;
  nonce: string;
}

export interface SiwfChannelStatus {
  state: 'pending' | 'completed';
  message?: string;
  signature?: string;
}

/**
 * Starts a Sign In With Farcaster request on the public relay. The nonce comes from the Quick Auth
 * server so it can later verify the signed message.
 */
export async function createSiwfChannel(siweUri: string): Promise<SiwfChannel> {
  const { nonce } = await quickAuth.generateNonce();
  const response = await fetch(`${RELAY_URL}/v1/channel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ siweUri, domain: getAuthDomain(), nonce }),
  });
  if (!response.ok) {
    throw new Error(`Relay channel creation failed with ${response.status}`);
  }
  const data = (await response.json()) as { channelToken?: string; url?: string };
  if (!data.channelToken || !data.url) {
    throw new Error('Relay returned an incomplete channel');
  }
  return { channelToken: data.channelToken, url: data.url, nonce };
}

export async function getSiwfChannelStatus(channelToken: string): Promise<SiwfChannelStatus> {
  const response = await fetch(`${RELAY_URL}/v1/channel/status`, {
    headers: { Authorization: `Bearer ${channelToken}` },
  });
  if (!response.ok) {
    throw new Error(`Relay status failed with ${response.status}`);
  }
  const data = (await response.json()) as { state?: string; message?: string; signature?: string };
  if (data.state === 'completed' && data.message && data.signature) {
    return { state: 'completed', message: data.message, signature: data.signature };
  }
  return { state: 'pending' };
}

/** The `Nonce:` line of a SIWE message. */
export function nonceFromSiweMessage(message: string): string | null {
  const match = message.match(/^Nonce: (\S+)$/m);
  return match ? match[1] : null;
}
