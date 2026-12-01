import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createClient } from '@libsql/client';
import { describe, expect, it } from 'vitest';
import { applyMigrations, migrationFiles } from './helpers/migrations';

const PHASE0 = '0007_phase0_access_control.sql';
const RENAISSANCE_AUTH = '0008_renaissance_auth_sessions.sql';

describe('migration 0007', () => {
  it('only adds columns and keeps existing rows intact', async () => {
    const client = createClient({ url: `file:${path.join(os.tmpdir(), `colab-mig-${randomUUID()}.sqlite3`)}` });
    const files = migrationFiles();
    expect(files).toContain(PHASE0);

    await applyMigrations(client, files.filter((file) => file < PHASE0));

    await client.execute(
      `INSERT INTO users (id, fid, username, createdAt, updatedAt) VALUES ('u1', '1', 'alice', 1, 1)`
    );
    await client.execute(
      `INSERT INTO collaborations (id, title, template, answers, participants, summary, createdByUserId, collaboratorIds, shareMode)
       VALUES ('c1', 'Old collab', '{}', '{}', '["alice"]', 's', 'alice', ',alice,', 'private')`
    );
    await client.execute(
      `INSERT INTO refresh_tokens (id, userId, tokenHash, expiresAt, createdAt) VALUES ('r1', 'u1', 'h', 9999999999, 1)`
    );

    const snapshot = async () => ({
      users: (await client.execute('SELECT id, fid, username FROM users')).rows,
      collaborations: (await client.execute('SELECT id, title, participants, createdByUserId, collaboratorIds FROM collaborations')).rows,
      refreshTokens: (await client.execute('SELECT id, userId, tokenHash FROM refresh_tokens')).rows,
    });
    const before = await snapshot();

    await applyMigrations(client, [PHASE0]);

    expect(await snapshot()).toEqual(before);
    const added = await client.execute(
      `SELECT c.ownerUserId, u.usernameVerifiedAt, r.scopes FROM collaborations c, users u, refresh_tokens r`
    );
    expect(added.rows[0]).toMatchObject({ ownerUserId: null, usernameVerifiedAt: null, scopes: null });

    const statements = (await import('node:fs')).readFileSync(path.resolve(__dirname, '../drizzle', PHASE0), 'utf8');
    expect(statements).not.toMatch(/\b(DROP|DELETE|UPDATE|RENAME)\b/i);
    client.close();
  });
});

describe('migration 0008', () => {
  it('only adds renaissance_auth_sessions', async () => {
    const client = createClient({ url: `file:${path.join(os.tmpdir(), `colab-mig-${randomUUID()}.sqlite3`)}` });
    const files = migrationFiles();
    expect(files).toContain(RENAISSANCE_AUTH);

    await applyMigrations(client, files.filter((file) => file < RENAISSANCE_AUTH));
    await applyMigrations(client, [RENAISSANCE_AUTH]);

    const table = await client.execute(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'renaissance_auth_sessions'`
    );
    expect(table.rows).toHaveLength(1);

    const statements = (await import('node:fs')).readFileSync(
      path.resolve(__dirname, '../drizzle', RENAISSANCE_AUTH),
      'utf8'
    );
    expect(statements).not.toMatch(/\b(DROP|DELETE|UPDATE|RENAME)\b/i);
    client.close();
  });
});
