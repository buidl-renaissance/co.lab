import type { NextApiRequest } from 'next';
import { verifyAccessToken } from '@/lib/jwt';
import { validateApiKey } from '@/db/auth';
import { FULL_ACCESS } from '@/lib/auth/scopes';

export interface McpUser {
  userId: string;
  scopes: string[];
  authMethod: 'jwt' | 'api_key' | 'legacy';
}

export interface McpAuthResult {
  success: boolean;
  user?: McpUser;
  error?: string;
}

const MISSING_AUTH = 'Missing authentication. Provide Authorization header with Bearer token or API key.';

/**
 * Every MCP request must authenticate. The shared MCP_API_KEY still works but isn't tied to a
 * user, so tools that read or change collaborations reject it.
 */
export async function validateMcpRequest(req: NextApiRequest): Promise<McpAuthResult> {
  const legacyApiKey = process.env.MCP_API_KEY;
  const authHeader = req.headers.authorization;
  const legacyHeaderKey = req.headers['x-mcp-api-key'];

  if (legacyApiKey && (legacyHeaderKey === legacyApiKey)) {
    return {
      success: true,
      user: {
        userId: 'legacy',
        scopes: [FULL_ACCESS],
        authMethod: 'legacy',
      },
    };
  }

  if (!authHeader) {
    return {
      success: false,
      error: MISSING_AUTH,
    };
  }

  if (!authHeader.startsWith('Bearer ')) {
    return {
      success: false,
      error: 'Invalid Authorization header format. Use: Bearer <token>',
    };
  }

  const token = authHeader.slice('Bearer '.length);

  if (legacyApiKey && token === legacyApiKey) {
    return {
      success: true,
      user: {
        userId: 'legacy',
        scopes: [FULL_ACCESS],
        authMethod: 'legacy',
      },
    };
  }

  if (token.startsWith('clb_')) {
    const result = await validateApiKey(token);
    if (result) {
      return {
        success: true,
        user: {
          userId: result.userId,
          scopes: result.scopes,
          authMethod: 'api_key',
        },
      };
    }
    return {
      success: false,
      error: 'Invalid or expired API key',
    };
  }

  const payload = await verifyAccessToken(token);
  if (payload) {
    return {
      success: true,
      user: {
        userId: payload.sub,
        scopes: payload.scopes,
        authMethod: 'jwt',
      },
    };
  }

  return {
    success: false,
    error: 'Invalid or expired access token',
  };
}

export function hasScope(user: McpUser, requiredScope: string): boolean {
  if (user.scopes.includes(FULL_ACCESS)) {
    return true;
  }
  return user.scopes.includes(requiredScope);
}

/** A tool is allowed by '*', its category scope (e.g. 'collab:read'), or its own name (older API keys). */
export function checkToolAccess(
  user: McpUser,
  toolName: string,
  requiredScope?: string
): { allowed: boolean; error?: string } {
  if (hasScope(user, toolName) || (requiredScope && hasScope(user, requiredScope))) {
    return { allowed: true };
  }

  return {
    allowed: false,
    error: `Access denied: missing scope '${requiredScope || toolName}' for tool '${toolName}'`,
  };
}
