import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createClient } from '@libsql/client';
import { applyMigrations, migrationFiles } from './helpers/migrations';

const dbFile = path.join(os.tmpdir(), `colab-test-${randomUUID()}.sqlite3`);

process.env.TURSO_DATABASE_URL = `file:${dbFile}`;
process.env.TURSO_AUTH_TOKEN = '';
process.env.JWT_SECRET = 'test-jwt-secret-0123456789abcdef';
process.env.SESSION_SECRET = 'test-session-secret-0123456789abcdef';
process.env.NEXT_PUBLIC_APP_URL = 'https://co.lab.test';
process.env.MCP_API_KEY = 'legacy-test-key';
process.env.NEYNAR_API_KEY = '';

const client = createClient({ url: `file:${dbFile}` });
await applyMigrations(client, migrationFiles());
client.close();
