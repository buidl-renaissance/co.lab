import type { NextApiRequest, NextApiResponse } from 'next';

const DEFAULT_APP_URL = 'https://co.lab.builddetroit.xyz';
const ALLOWED_HEADERS = 'Authorization, Content-Type, Accept, X-Requested-With, Idempotency-Key';

function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

export function getAllowedOrigins(): string[] {
  const origins = new Set<string>();
  const appOrigin = originOf(process.env.NEXT_PUBLIC_APP_URL) || originOf(DEFAULT_APP_URL);
  if (appOrigin) origins.add(appOrigin);
  for (const entry of (process.env.CORS_ALLOWED_ORIGINS || '').split(',')) {
    const origin = originOf(entry.trim());
    if (origin) origins.add(origin);
  }
  if (process.env.NODE_ENV !== 'production') {
    origins.add('http://localhost:3000');
  }
  return Array.from(origins);
}

export function isAllowedOrigin(origin: string | undefined): boolean {
  return !!origin && getAllowedOrigins().includes(origin);
}

interface CorsOptions {
  methods: string[];
  /** Anyone may read without credentials (public share links). */
  public?: boolean;
}

/**
 * Credentialed CORS only for allow-listed browser origins. Native clients such as Drifter
 * send a Bearer token and don't need CORS at all. Returns true when a preflight was answered.
 */
export function applyCors(req: NextApiRequest, res: NextApiResponse, options: CorsOptions): boolean {
  const methods = Array.from(new Set([...options.methods, 'OPTIONS'])).join(',');
  const origin = req.headers.origin;

  if (options.public) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  } else if (isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin as string);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader('Access-Control-Allow-Headers', ALLOWED_HEADERS);

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}
