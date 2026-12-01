import { createClient } from '@farcaster/quick-auth';
import { NEYNAR_API_KEY } from '@/lib/framesConfig';

const quickAuth = createClient();
const DEFAULT_APP_URL = 'https://co.lab.builddetroit.xyz';

/** The domain Quick Auth tokens and SIWF messages must be issued for. */
export function getAuthDomain(): string {
  if (process.env.QUICK_AUTH_DOMAIN) return process.env.QUICK_AUTH_DOMAIN;
  try {
    return new URL(process.env.NEXT_PUBLIC_APP_URL || DEFAULT_APP_URL).host;
  } catch {
    return new URL(DEFAULT_APP_URL).host;
  }
}

function fidFromSubject(sub: unknown): string | null {
  if (typeof sub === 'number' && Number.isInteger(sub) && sub > 0) return String(sub);
  if (typeof sub === 'string' && /^[1-9]\d*$/.test(sub)) return sub;
  return null;
}

/** Verify a Farcaster Quick Auth JWT (from `sdk.quickAuth.getToken()`) and return its fid. */
export async function verifyQuickAuthToken(token: string): Promise<string | null> {
  try {
    const payload = await quickAuth.verifyJwt({ token, domain: getAuthDomain() });
    return fidFromSubject(payload.sub);
  } catch (error) {
    console.warn('Quick Auth token rejected:', error instanceof Error ? error.message : error);
    return null;
  }
}

/** Verify a Sign In With Farcaster message + signature (from the relay) and return its fid. */
export async function verifySiwfMessage(message: string, signature: string): Promise<string | null> {
  try {
    const { token } = await quickAuth.verifySiwf({ message, signature, domain: getAuthDomain() });
    return verifyQuickAuthToken(token);
  } catch (error) {
    console.warn('SIWF verification failed:', error instanceof Error ? error.message : error);
    return null;
  }
}

export interface TrustedFarcasterProfile {
  username: string | null;
  displayName?: string;
  pfpUrl?: string;
}

/**
 * Username for a verified fid from a source the caller can't influence: Neynar when configured,
 * otherwise the official fname registry. Returns a null username when neither answers.
 */
export async function lookupFarcasterProfile(fid: string): Promise<TrustedFarcasterProfile> {
  if (NEYNAR_API_KEY && NEYNAR_API_KEY !== 'replace-with-neynar-api-key') {
    try {
      const response = await fetch(`https://api.neynar.com/v2/farcaster/user/bulk?fids=${encodeURIComponent(fid)}`, {
        headers: { 'x-api-key': NEYNAR_API_KEY },
      });
      if (response.ok) {
        const data = (await response.json()) as {
          users?: Array<{ fid: number; username?: string; display_name?: string; pfp_url?: string }>;
        };
        const user = data.users?.find((u) => String(u.fid) === fid);
        if (user?.username) {
          return { username: user.username, displayName: user.display_name, pfpUrl: user.pfp_url };
        }
      }
    } catch (error) {
      console.warn('Neynar profile lookup failed:', error);
    }
  }

  try {
    const response = await fetch(`https://fnames.farcaster.xyz/transfers/current?fid=${encodeURIComponent(fid)}`);
    if (response.ok) {
      const data = (await response.json()) as { transfer?: { username?: string; to?: number } };
      if (data.transfer?.username && String(data.transfer.to) === fid) {
        return { username: data.transfer.username };
      }
    }
  } catch (error) {
    console.warn('fname registry lookup failed:', error);
  }

  return { username: null };
}
