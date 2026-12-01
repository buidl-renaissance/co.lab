import { eq } from 'drizzle-orm';
import { db } from './drizzle';
import { renaissanceAuthSessions } from './schema';

export interface RenaissanceAuthSession {
  token: string;
  expiresAt: Date;
  userId: string | null;
  consumedAt: Date | null;
  createdAt: Date;
}

function rowToSession(row: typeof renaissanceAuthSessions.$inferSelect): RenaissanceAuthSession {
  return {
    token: row.token,
    expiresAt: row.expiresAt,
    userId: row.userId ?? null,
    consumedAt: row.consumedAt ?? null,
    createdAt: row.createdAt,
  };
}

export async function createRenaissanceAuthSession(
  token: string,
  expiresAt: Date
): Promise<RenaissanceAuthSession> {
  const now = new Date();
  await db.insert(renaissanceAuthSessions).values({
    token,
    expiresAt,
    userId: null,
    consumedAt: null,
    createdAt: now,
  });
  return { token, expiresAt, userId: null, consumedAt: null, createdAt: now };
}

export async function getRenaissanceAuthSession(token: string): Promise<RenaissanceAuthSession | null> {
  const results = await db
    .select()
    .from(renaissanceAuthSessions)
    .where(eq(renaissanceAuthSessions.token, token))
    .limit(1);
  if (results.length === 0) return null;
  return rowToSession(results[0]);
}

export async function completeRenaissanceAuthSession(
  token: string,
  userId: string
): Promise<RenaissanceAuthSession | null> {
  const existing = await getRenaissanceAuthSession(token);
  if (!existing) return null;
  if (existing.expiresAt.getTime() <= Date.now()) return null;
  if (existing.userId && existing.userId !== userId) return null;

  if (!existing.userId) {
    await db
      .update(renaissanceAuthSessions)
      .set({ userId })
      .where(eq(renaissanceAuthSessions.token, token));
  }

  return { ...existing, userId };
}

export async function markRenaissanceAuthConsumed(token: string): Promise<void> {
  await db
    .update(renaissanceAuthSessions)
    .set({ consumedAt: new Date() })
    .where(eq(renaissanceAuthSessions.token, token));
}
