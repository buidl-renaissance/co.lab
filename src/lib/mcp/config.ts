import { McpToolDefinition, JsonValue, McpCallContext, McpAccessError, ToolHandler } from './types';
import { globalToolRegistry } from './registry';
import {
  getCollaborationWithAccess,
  createCollaboration,
  updateCollaboration,
  deleteCollaboration,
  getMemberCollaborationsWithAccess,
} from '@/db/collaboration';
import { getUserById, getUserByFid, getUserByUsername } from '@/db/user';
import { getAllGitHubRepos, getIssueLinksForCollaboration } from '@/db/github';
import { isMember, isOwner, type Principal } from '@/lib/auth/access';
import { getSecurityLevel } from '@/lib/auth/security';

// Tool definitions with rich schemas for discoverability

export const toolDefinitions: McpToolDefinition[] = [
  {
    name: 'whoami',
    requiredScope: 'user:read',
    description:
      'Return the authenticated user and the server securityLevel. Clients should not send collaboration data while securityLevel < 1.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    outputSchema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: {
          type: 'object',
          properties: {
            user: { type: ['object', 'null'] },
            authMethod: { type: 'string' },
            scopes: { type: 'array', items: { type: 'string' } },
            securityLevel: { type: 'number' },
          },
        },
      },
      required: ['success'],
    },
  },
  // =====================
  // Collaboration Tools
  // =====================
  {
    name: 'listCollaborations',
    requiredScope: 'collab:read',
    description: 'List the collaborations you are a member of.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    outputSchema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: {
          type: 'array',
          items: { type: 'object' },
        },
        error: { type: 'string' },
      },
      required: ['success'],
    },
  },
  {
    name: 'getCollaboration',
    requiredScope: 'collab:read',
    description: 'Get a collaboration you are a member of by id.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The collaboration ID (UUID)' },
      },
      required: ['id'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: { type: 'object' },
        error: { type: 'string' },
      },
      required: ['success'],
    },
  },
  {
    name: 'createCollaborationFromTranscript',
    requiredScope: 'collab:write',
    description:
      'Create a new collaboration from a transcript and template id.',
    inputSchema: {
      type: 'object',
      properties: {
        transcript: { type: 'string', description: 'The transcript text content' },
        templateId: { type: 'string', description: 'The template ID to use' },
      },
      required: ['transcript', 'templateId'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: { type: 'object' },
        error: { type: 'string' },
      },
      required: ['success'],
    },
  },
  {
    name: 'createCollaboration',
    requiredScope: 'collab:write',
    description: 'Create a new collaboration with full control over all fields.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'The collaboration title' },
        templateId: { type: 'string', description: 'The template ID' },
        templateName: { type: 'string', description: 'The template name' },
        description: { type: 'string', description: 'Optional description' },
        participants: {
          type: 'array',
          items: { type: 'string' },
          description: 'Array of participant usernames',
        },
        answers: {
          type: 'object',
          description: 'Key-value map of answers',
        },
        status: {
          type: 'string',
          enum: ['active', 'completed', 'archived'],
          description: 'Collaboration status',
        },
        summary: { type: 'string', description: 'Summary text' },
        createdByUsername: { type: 'string', description: 'Ignored. The creator is always the authenticated user.' },
      },
      required: ['title', 'templateId', 'templateName'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: { type: 'object' },
        error: { type: 'string' },
      },
      required: ['success'],
    },
  },
  {
    name: 'updateCollaboration',
    requiredScope: 'collab:write',
    description: 'Update an existing collaboration by id.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The collaboration ID (UUID)' },
        title: { type: 'string', description: 'Updated title' },
        description: { type: 'string', description: 'Updated description' },
        status: {
          type: 'string',
          enum: ['active', 'completed', 'archived'],
          description: 'Updated status',
        },
        summary: { type: 'string', description: 'Updated summary' },
        participants: {
          type: 'array',
          items: { type: 'string' },
          description: 'Updated participants array',
        },
        answers: {
          type: 'object',
          description: 'Updated answers object',
        },
        analysis: {
          type: 'object',
          description: 'Updated analysis object',
        },
        transcripts: {
          type: 'array',
          items: { type: 'string' },
          description: 'Updated transcripts array',
        },
        eventDetails: {
          type: 'object',
          description: 'Updated event details',
        },
      },
      required: ['id'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: { type: 'object' },
        error: { type: 'string' },
      },
      required: ['success'],
    },
  },
  {
    name: 'deleteCollaboration',
    requiredScope: 'collab:delete',
    description: 'Delete a collaboration you own by id.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The collaboration ID (UUID)' },
      },
      required: ['id'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        deleted: { type: 'boolean' },
        error: { type: 'string' },
      },
      required: ['success'],
    },
  },
  {
    name: 'listCollaborationsByUsername',
    requiredScope: 'collab:read',
    description: 'List collaborations you share with a specific user.',
    inputSchema: {
      type: 'object',
      properties: {
        username: { type: 'string', description: 'The username to filter by' },
      },
      required: ['username'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: {
          type: 'array',
          items: { type: 'object' },
        },
        error: { type: 'string' },
      },
      required: ['success'],
    },
  },
  // =====================
  // User Tools
  // =====================
  {
    name: 'getUserByFid',
    requiredScope: 'user:read',
    description: 'Look up a user by their Farcaster ID (fid).',
    inputSchema: {
      type: 'object',
      properties: {
        fid: { type: 'string', description: 'The Farcaster ID' },
      },
      required: ['fid'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            fid: { type: 'string' },
            username: { type: 'string' },
            displayName: { type: 'string' },
            pfpUrl: { type: 'string' },
            createdAt: { type: 'string' },
            updatedAt: { type: 'string' },
          },
        },
        error: { type: 'string' },
      },
      required: ['success'],
    },
  },
  {
    name: 'getUserByUsername',
    requiredScope: 'user:read',
    description: 'Look up a user by their username.',
    inputSchema: {
      type: 'object',
      properties: {
        username: { type: 'string', description: 'The username to look up' },
      },
      required: ['username'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            fid: { type: 'string' },
            username: { type: 'string' },
            displayName: { type: 'string' },
            pfpUrl: { type: 'string' },
            createdAt: { type: 'string' },
            updatedAt: { type: 'string' },
          },
        },
        error: { type: 'string' },
      },
      required: ['success'],
    },
  },
  // =====================
  // GitHub Tools
  // =====================
  {
    name: 'listGithubRepos',
    requiredScope: 'github:read',
    description: 'List all linked GitHub repositories.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    outputSchema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              owner: { type: 'string' },
              name: { type: 'string' },
              displayName: { type: 'string' },
              projectId: { type: 'string' },
              isDefault: { type: 'boolean' },
              createdAt: { type: 'string' },
              updatedAt: { type: 'string' },
            },
          },
        },
        error: { type: 'string' },
      },
      required: ['success'],
    },
  },
  {
    name: 'getGithubIssueLinks',
    requiredScope: 'collab:read',
    description: 'Get all GitHub issue links for a specific collaboration.',
    inputSchema: {
      type: 'object',
      properties: {
        collaborationId: { type: 'string', description: 'The collaboration ID (UUID)' },
      },
      required: ['collaborationId'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              collaborationId: { type: 'string' },
              githubRepoId: { type: 'string' },
              issueNumber: { type: 'number' },
              issueUrl: { type: 'string' },
              issueState: { type: 'string' },
              lastSyncedAt: { type: 'string' },
              createdAt: { type: 'string' },
              updatedAt: { type: 'string' },
            },
          },
        },
        error: { type: 'string' },
      },
      required: ['success'],
    },
  },
];


function requirePrincipal(context: McpCallContext): Principal {
  if (!context.principal) {
    throw new McpAccessError(
      'This tool needs a user-bound credential (access token or API key). The shared MCP_API_KEY is not tied to a user.'
    );
  }
  return context.principal;
}

const notFound = { success: false, error: 'Collaboration not found' } as unknown as JsonValue;

async function findForMember(id: string, principal: Principal) {
  const found = await getCollaborationWithAccess(id);
  return found && isMember(found.access, principal) ? found : null;
}

function definition(name: string): McpToolDefinition {
  const def = toolDefinitions.find((t) => t.name === name);
  if (!def) throw new Error(`Missing MCP tool definition: ${name}`);
  return def;
}

function register(name: string, handler: ToolHandler) {
  globalToolRegistry.registerTool(definition(name), handler);
}

let registered = false;

export function registerMcpTools() {
  if (registered) {
    return;
  }

  register('whoami', async (_args, context) => {
    const user = context.principal ? await getUserById(context.principal.userId) : null;
    return {
      success: true,
      data: {
        user: user
          ? {
              id: user.id,
              fid: user.fid,
              username: user.username ?? null,
              displayName: user.displayName ?? null,
              pfpUrl: user.pfpUrl ?? null,
              usernameVerified: !!context.principal?.username,
            }
          : null,
        authMethod: context.authMethod,
        scopes: context.scopes,
        securityLevel: getSecurityLevel(),
      },
    } as unknown as JsonValue;
  });

  register('listCollaborations', async (_args, context) => {
    const principal = requirePrincipal(context);
    const collaborations = (await getMemberCollaborationsWithAccess(principal)).map((c) => c.collaboration);
    return {
      success: true,
      data: collaborations,
    } as unknown as JsonValue;
  });

  register('getCollaboration', async (args, context) => {
    const principal = requirePrincipal(context);
    const parsed = (args ?? {}) as { id?: string };
    if (!parsed.id || typeof parsed.id !== 'string') {
      throw new Error('Missing or invalid "id"');
    }

    const found = await findForMember(parsed.id, principal);
    if (!found) return notFound;

    return {
      success: true,
      data: found.collaboration,
    } as unknown as JsonValue;
  });

  register('createCollaborationFromTranscript', async (args, context) => {
    const principal = requirePrincipal(context);
    const parsed = (args ?? {}) as {
      transcript?: string;
      templateId?: string;
    };

    if (!parsed.transcript || typeof parsed.transcript !== 'string') {
      throw new Error('Missing or invalid "transcript"');
    }
    if (!parsed.templateId || typeof parsed.templateId !== 'string') {
      throw new Error('Missing or invalid "templateId"');
    }

    const collaboration = await createCollaboration({
      title: 'New collaboration',
      description: '',
      template: {
        id: parsed.templateId,
        name: parsed.templateId,
        tag: parsed.templateId.toUpperCase(),
        description: '',
        icon: '📝',
      },
      participants: [],
      answers: {},
      status: 'active',
      analysis: undefined,
      transcripts: [parsed.transcript],
      summary: '',
      createdByUsername: principal.username,
      ownerUserId: principal.userId,
    });

    return {
      success: true,
      data: collaboration,
    } as unknown as JsonValue;
  });

  register('createCollaboration', async (args, context) => {
    const principal = requirePrincipal(context);
    const parsed = (args ?? {}) as {
      title?: string;
      templateId?: string;
      templateName?: string;
      description?: string;
      participants?: string[];
      answers?: Record<string, string>;
      status?: 'active' | 'completed' | 'archived';
      summary?: string;
    };

    if (!parsed.title || typeof parsed.title !== 'string') {
      throw new Error('Missing or invalid "title"');
    }
    if (!parsed.templateId || typeof parsed.templateId !== 'string') {
      throw new Error('Missing or invalid "templateId"');
    }
    if (!parsed.templateName || typeof parsed.templateName !== 'string') {
      throw new Error('Missing or invalid "templateName"');
    }

    const collaboration = await createCollaboration({
      title: parsed.title,
      description: parsed.description || '',
      template: {
        id: parsed.templateId,
        name: parsed.templateName,
        tag: parsed.templateId.toUpperCase(),
        description: '',
        icon: '📝',
      },
      participants: parsed.participants || [],
      answers: parsed.answers || {},
      status: parsed.status || 'active',
      analysis: undefined,
      transcripts: [],
      summary: parsed.summary || '',
      createdByUsername: principal.username,
      ownerUserId: principal.userId,
    });

    return {
      success: true,
      data: collaboration,
    } as unknown as JsonValue;
  });

  register('updateCollaboration', async (args, context) => {
    const principal = requirePrincipal(context);
    const parsed = (args ?? {}) as {
      id?: string;
      title?: string;
      description?: string;
      status?: 'active' | 'completed' | 'archived';
      summary?: string;
      participants?: string[];
      answers?: Record<string, string>;
      analysis?: unknown;
      transcripts?: string[];
      eventDetails?: unknown;
    };

    if (!parsed.id || typeof parsed.id !== 'string') {
      throw new Error('Missing or invalid "id"');
    }

    if (!(await findForMember(parsed.id, principal))) return notFound;

    const updates: Record<string, unknown> = {};
    if (parsed.title !== undefined) updates.title = parsed.title;
    if (parsed.description !== undefined) updates.description = parsed.description;
    if (parsed.status !== undefined) updates.status = parsed.status;
    if (parsed.summary !== undefined) updates.summary = parsed.summary;
    if (parsed.participants !== undefined) updates.participants = parsed.participants;
    if (parsed.answers !== undefined) updates.answers = parsed.answers;
    if (parsed.analysis !== undefined) updates.analysis = parsed.analysis;
    if (parsed.transcripts !== undefined) updates.transcripts = parsed.transcripts;
    if (parsed.eventDetails !== undefined) updates.eventDetails = parsed.eventDetails;

    const collaboration = await updateCollaboration(parsed.id, updates);
    if (!collaboration) return notFound;

    return {
      success: true,
      data: collaboration,
    } as unknown as JsonValue;
  });

  register('deleteCollaboration', async (args, context) => {
    const principal = requirePrincipal(context);
    const parsed = (args ?? {}) as { id?: string };
    if (!parsed.id || typeof parsed.id !== 'string') {
      throw new Error('Missing or invalid "id"');
    }

    const found = await findForMember(parsed.id, principal);
    if (!found) return notFound;
    if (!isOwner(found.access, principal)) {
      throw new McpAccessError('Only the collaboration owner can delete it');
    }

    const deleted = await deleteCollaboration(parsed.id);
    return {
      success: true,
      deleted,
    } as unknown as JsonValue;
  });

  register('listCollaborationsByUsername', async (args, context) => {
    const principal = requirePrincipal(context);
    const parsed = (args ?? {}) as { username?: string };
    if (!parsed.username || typeof parsed.username !== 'string') {
      throw new Error('Missing or invalid "username"');
    }

    const other = await getUserByUsername(parsed.username);
    const otherPrincipal: Principal = { userId: other?.id ?? '', username: parsed.username };
    const collaborations = (await getMemberCollaborationsWithAccess(principal))
      .filter(({ access }) => isMember(access, otherPrincipal))
      .map((c) => c.collaboration);

    return {
      success: true,
      data: collaborations,
    } as unknown as JsonValue;
  });

  register('getUserByFid', async (args) => {
    const parsed = (args ?? {}) as { fid?: string };
    if (!parsed.fid || typeof parsed.fid !== 'string') {
      throw new Error('Missing or invalid "fid"');
    }

    const user = await getUserByFid(parsed.fid);
    if (!user) {
      return {
        success: false,
        error: 'User not found',
      } as unknown as JsonValue;
    }

    return {
      success: true,
      data: {
        id: user.id,
        fid: user.fid,
        username: user.username,
        displayName: user.displayName,
        pfpUrl: user.pfpUrl,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      },
    } as unknown as JsonValue;
  });

  register('getUserByUsername', async (args) => {
    const parsed = (args ?? {}) as { username?: string };
    if (!parsed.username || typeof parsed.username !== 'string') {
      throw new Error('Missing or invalid "username"');
    }

    const user = await getUserByUsername(parsed.username);
    if (!user) {
      return {
        success: false,
        error: 'User not found',
      } as unknown as JsonValue;
    }

    return {
      success: true,
      data: {
        id: user.id,
        fid: user.fid,
        username: user.username,
        displayName: user.displayName,
        pfpUrl: user.pfpUrl,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      },
    } as unknown as JsonValue;
  });

  register('listGithubRepos', async () => {
    const repos = await getAllGitHubRepos();
    return {
      success: true,
      data: repos.map((repo) => ({
        id: repo.id,
        owner: repo.owner,
        name: repo.name,
        displayName: repo.displayName,
        projectId: repo.projectId,
        isDefault: repo.isDefault,
        createdAt: repo.createdAt.toISOString(),
        updatedAt: repo.updatedAt.toISOString(),
      })),
    } as unknown as JsonValue;
  });

  register('getGithubIssueLinks', async (args, context) => {
    const principal = requirePrincipal(context);
    const parsed = (args ?? {}) as { collaborationId?: string };
    if (!parsed.collaborationId || typeof parsed.collaborationId !== 'string') {
      throw new Error('Missing or invalid "collaborationId"');
    }

    if (!(await findForMember(parsed.collaborationId, principal))) return notFound;

    const issueLinks = await getIssueLinksForCollaboration(parsed.collaborationId);
    return {
      success: true,
      data: issueLinks.map((link) => ({
        id: link.id,
        collaborationId: link.collaborationId,
        githubRepoId: link.githubRepoId,
        issueNumber: link.issueNumber,
        issueUrl: link.issueUrl,
        issueState: link.issueState,
        lastSyncedAt: link.lastSyncedAt.toISOString(),
        createdAt: link.createdAt.toISOString(),
        updatedAt: link.updatedAt.toISOString(),
      })),
    } as unknown as JsonValue;
  });

  registered = true;
}
