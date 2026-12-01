import fs from 'node:fs';
import path from 'node:path';
import type { Client } from '@libsql/client';

export const MIGRATIONS_DIR = path.resolve(__dirname, '../../drizzle');

export function migrationFiles(): string[] {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort();
}

export function migrationStatements(file: string): string[] {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
  return sql
    .split('--> statement-breakpoint')
    .map((chunk) =>
      chunk
        .split('\n')
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n')
    )
    .flatMap((chunk) => chunk.split(';'))
    .map((statement) => statement.trim())
    .filter(Boolean);
}

export async function applyMigrations(client: Client, files: string[]): Promise<void> {
  for (const file of files) {
    for (const statement of migrationStatements(file)) {
      await client.execute(statement);
    }
  }
}
