import { isJwtSecretConfigured } from '@/lib/jwt';

/**
 * Reported by the MCP `whoami` tool. Drifter keeps its co.lab source disabled until this is >= 1
 * (integration plan decision 12).
 *
 * 1: callers are authenticated, collaborations are scoped to members, share/revoke is owner-only,
 *    keys are bound to a verified session, and MCP has no anonymous access.
 *
 * Production reports 0 while JWT_SECRET is unset, because tokens and sessions would then be
 * signed with the public development secret.
 */
export const SECURITY_LEVEL = 1;

export function getSecurityLevel(): number {
  if (process.env.NODE_ENV === 'production' && !isJwtSecretConfigured()) return 0;
  return SECURITY_LEVEL;
}
