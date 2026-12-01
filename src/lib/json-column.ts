import { customType } from 'drizzle-orm/sqlite-core';

/**
 * Decode a SQLite TEXT JSON column without throwing. Production rows predate
 * `mode: 'json'` and may store a bare tag (`artwork`) or a CSV; libSQL can also
 * hand back a value that is already parsed. Drizzle's built-in JSON mode always
 * calls `JSON.parse`, which 500s the whole list on the first bad row.
 */
export function decodeJson(value: unknown): unknown {
  if (value == null) return null;
  if (Array.isArray(value) || (typeof value === 'object' && !(value instanceof Uint8Array))) {
    return value;
  }
  let text: string;
  if (typeof value === 'string') {
    text = value;
  } else if (value instanceof Uint8Array) {
    text = new TextDecoder().decode(value);
  } else {
    return value;
  }
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return trimmed;
  }
}

/** Tags / participants / transcripts: JSON array, CSV, or a single token. */
export function asStringList(value: unknown): string[] {
  const decoded = decodeJson(value);
  if (decoded == null) return [];
  if (Array.isArray(decoded)) {
    return decoded.filter((item): item is string => typeof item === 'string' && item.trim() !== '');
  }
  if (typeof decoded === 'string') {
    if (decoded.includes(',')) {
      return decoded.split(',').map((item) => item.trim()).filter(Boolean);
    }
    return [decoded];
  }
  return [];
}

/** TEXT column that JSON-stringifies on write and never throws on read. */
export function jsonColumn<T>(name: string) {
  return customType<{ data: T; driverData: string | null }>({
    dataType() {
      return 'text';
    },
    toDriver(value: T): string | null {
      if (value === null || value === undefined) return null;
      return JSON.stringify(value);
    },
    fromDriver(value: unknown): T {
      return decodeJson(value) as T;
    },
  })(name);
}
