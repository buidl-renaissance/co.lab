import type { NextApiRequest, NextApiResponse } from 'next';
import {
  JsonRpcRequest,
  JsonRpcResponse,
  JsonRpcErrorObject,
  JsonValue,
  McpAccessError,
  McpCallContext,
} from '@/lib/mcp/types';
import { globalToolRegistry } from '@/lib/mcp/registry';
import { registerMcpTools, toolDefinitions } from '@/lib/mcp/config';
import { validateMcpRequest, checkToolAccess, McpUser } from '@/lib/mcp/auth';
import { getUserById, verifiedUsername } from '@/db/user';

async function buildCallContext(user: McpUser): Promise<McpCallContext | null> {
  const base = { userId: user.userId, scopes: user.scopes, authMethod: user.authMethod };
  if (user.authMethod === 'legacy') {
    return { ...base, principal: null };
  }
  const dbUser = await getUserById(user.userId);
  if (!dbUser) return null;
  return { ...base, principal: { userId: dbUser.id, username: verifiedUsername(dbUser) } };
}

const rateLimitWindowMs = 60_000;
const rateLimitMaxRequests = 60;

type RateEntry = {
  count: number;
  windowStart: number;
};

const rateMap = new Map<string, RateEntry>();

function makeError(
  id: JsonRpcRequest['id'],
  code: number,
  message: string,
  data?: JsonRpcErrorObject['data'],
): JsonRpcResponse {
  return {
    jsonrpc: '2.0',
    id,
    error: {
      code,
      message,
      data,
    },
  };
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<JsonRpcResponse>,
) {
  if (req.method !== 'POST') {
    res
      .status(405)
      .json(
        makeError(null, -32600, 'Method not allowed. Use POST for MCP JSON-RPC'),
      );
    return;
  }

  registerMcpTools();

  const authResult = await validateMcpRequest(req);
  if (!authResult.success || !authResult.user) {
    res
      .status(401)
      .json(
        makeError(
          null,
          401,
          authResult.error || 'Unauthorized MCP request',
        ),
      );
    return;
  }

  const mcpUser: McpUser = authResult.user;
  const callContext = await buildCallContext(mcpUser);
  if (!callContext) {
    res.status(401).json(makeError(null, 401, 'Unknown user for this credential'));
    return;
  }

  const ip =
    (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    'unknown';

  const now = Date.now();
  const existing = rateMap.get(ip);
  if (!existing || now - existing.windowStart > rateLimitWindowMs) {
    rateMap.set(ip, { count: 1, windowStart: now });
  } else if (existing.count >= rateLimitMaxRequests) {
    res
      .status(429)
      .json(makeError(null, 429, 'Rate limit exceeded for MCP endpoint'));
    return;
  } else {
    existing.count += 1;
  }

  const body = req.body as JsonRpcRequest;

  if (!body || body.jsonrpc !== '2.0' || typeof body.method !== 'string') {
    res
      .status(400)
      .json(makeError(null, -32600, 'Invalid JSON-RPC 2.0 request'));
    return;
  }

  const { id, method, params } = body;
  const start = Date.now();

  try {
    if (method === 'tools/list') {
      res.status(200).json({
        jsonrpc: '2.0',
        id,
        result: {
          tools: toolDefinitions,
        },
      });
      return;
    }

    if (method === 'tools/call') {
      if (
        !params ||
        typeof (params as { name?: unknown }).name !== 'string'
      ) {
        res
          .status(400)
          .json(makeError(id, -32602, 'Invalid params: missing tool name'));
        return;
      }

      const { name, arguments: args } = params as {
        name: string;
        arguments?: unknown;
      };

      const toolDef = toolDefinitions.find((t) => t.name === name);
      if (toolDef) {
        const accessCheck = checkToolAccess(mcpUser, name, toolDef.requiredScope);
        if (!accessCheck.allowed) {
          res
            .status(403)
            .json(makeError(id, 403, accessCheck.error || 'Access denied'));
          return;
        }
      }

      const result = await globalToolRegistry.callTool({
        name,
        arguments: args as JsonValue | undefined,
      }, callContext);

      res.status(200).json({
        jsonrpc: '2.0',
        id,
        result,
      });
      return;
    }

    res.status(404).json(makeError(id, -32601, 'Method not found'));
  } catch (error) {
    if (error instanceof McpAccessError) {
      res.status(403).json(makeError(id, 403, error.message));
      return;
    }
    console.error('MCP handler error:', error);
    res.status(500).json(
      makeError(id, -32603, 'Internal MCP server error', {
        message:
          error instanceof Error ? error.message : 'Unknown error occurred',
      }),
    );
  } finally {
    const durationMs = Date.now() - start;
    console.log(
      JSON.stringify({
        type: 'mcp_call',
        method,
        id,
        ip,
        userId: mcpUser.userId,
        authMethod: mcpUser.authMethod,
        durationMs,
      }),
    );
  }
}


