export const SCOPES = [
  'user:read',
  'collab:read',
  'collab:write',
  'collab:share',
  'collab:delete',
  'github:read',
] as const;

export type Scope = (typeof SCOPES)[number];

export const FULL_ACCESS = '*';

/**
 * Older API keys hold MCP tool names as scopes, so a tool name keeps working alongside
 * the category scope it belongs to.
 */
export function scopeAllows(granted: string[], required: Scope, toolAliases: string[] = []): boolean {
  if (granted.includes(FULL_ACCESS) || granted.includes(required)) return true;
  return toolAliases.some((alias) => granted.includes(alias));
}

/** Returns the requested scopes if every entry is known, otherwise null. */
export function normalizeRequestedScopes(requested: unknown): string[] | null {
  if (requested === undefined || requested === null) return [FULL_ACCESS];
  if (!Array.isArray(requested) || requested.length === 0) return null;
  const known = new Set<string>([FULL_ACCESS, ...SCOPES]);
  const unique = Array.from(new Set(requested));
  if (!unique.every((scope) => typeof scope === 'string' && known.has(scope))) return null;
  return unique as string[];
}
