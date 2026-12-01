import { getAddress, verifyMessage } from 'ethers';
import { upsertVerifiedFarcasterUser, type User } from '@/db/user';
import { lookupFarcasterProfile } from '@/lib/auth/farcaster';

export const RENAISSANCE_COOKIE = 'colab_renaissance';
export const RENAISSANCE_TTL_SECONDS = 5 * 60;
export const RENAISSANCE_APP_NAME = 'co.lab';
export const RENAISSANCE_OPEN_URL = 'https://renaissance.app/open';

const DEFAULT_APP_URL = 'https://co.lab.builddetroit.xyz';
const DEFAULT_PEOPLE_API_URL = 'https://people.builddetroit.xyz';

export function renaissanceAuthMessage(token: string): string {
  return `Authenticate session: ${token}`;
}

export function getAppOrigin(): string {
  try {
    return new URL(process.env.NEXT_PUBLIC_APP_URL || DEFAULT_APP_URL).origin;
  } catch {
    return new URL(DEFAULT_APP_URL).origin;
  }
}

export function getPeopleApiBase(): string {
  const raw = process.env.PEOPLE_API_URL || DEFAULT_PEOPLE_API_URL;
  return raw.replace(/\/$/, '');
}

export function renaissanceCallbackUrl(origin = getAppOrigin()): string {
  return `${origin}/api/auth/renaissance/complete`;
}

/** Deep link the Renaissance app already handles in App.tsx / AuthenticateScreen. */
export function renaissanceAuthUrl(
  token: string,
  callbackUrl = renaissanceCallbackUrl(),
  appName = RENAISSANCE_APP_NAME
): string {
  const params = new URLSearchParams({ token, callbackUrl, appName });
  return `renaissance://authenticate?${params.toString()}`;
}

export function recoverSessionAddress(token: string, signature: string): string | null {
  try {
    return getAddress(verifyMessage(renaissanceAuthMessage(token), signature));
  } catch {
    return null;
  }
}

export interface PeopleUser {
  id: number | string;
  username?: string | null;
  name?: string | null;
  displayName?: string | null;
  profilePicture?: string | null;
  pfpUrl?: string | null;
  farcasterId?: string | number | null;
  publicAddress?: string | null;
  status?: string | null;
}

function positiveFid(value: unknown): string | null {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) return String(value);
  if (typeof value === 'string' && /^[1-9]\d*$/.test(value)) return value;
  return null;
}

/** co.lab users are keyed by fid. Linked Farcaster accounts keep that fid; others use `r:{peopleId}`. */
export function colabFidFromPeopleUser(people: PeopleUser): string {
  return positiveFid(people.farcasterId) || `r:${people.id}`;
}

function addressCandidates(address: string): string[] {
  const candidates = [address, address.toLowerCase()];
  try {
    candidates.push(getAddress(address));
  } catch {
    // ignore invalid checksum
  }
  return [...new Set(candidates)];
}

export async function lookupPeopleUserByAddress(address: string): Promise<PeopleUser | null> {
  const base = getPeopleApiBase();
  for (const candidate of addressCandidates(address)) {
    try {
      const response = await fetch(`${base}/api/users/address/${encodeURIComponent(candidate)}`);
      if (!response.ok) continue;
      const data = (await response.json()) as PeopleUser | PeopleUser[];
      const user = Array.isArray(data) ? data[0] : data;
      if (user && user.id !== undefined && user.id !== null) return user;
    } catch (error) {
      console.warn('People address lookup failed:', error);
    }
  }
  return null;
}

export async function upsertVerifiedRenaissanceUser(people: PeopleUser): Promise<User> {
  const fid = colabFidFromPeopleUser(people);
  const profile: { username: string | null; displayName?: string; pfpUrl?: string } = {
    username: people.username || null,
    displayName: people.displayName || people.name || undefined,
    pfpUrl: people.profilePicture || people.pfpUrl || undefined,
  };

  const farcasterFid = positiveFid(people.farcasterId);
  if (farcasterFid) {
    const farcaster = await lookupFarcasterProfile(farcasterFid);
    if (!profile.username && farcaster.username) profile.username = farcaster.username;
    if (!profile.displayName && farcaster.displayName) profile.displayName = farcaster.displayName;
    if (!profile.pfpUrl && farcaster.pfpUrl) profile.pfpUrl = farcaster.pfpUrl;
  }

  return upsertVerifiedFarcasterUser(fid, profile);
}
