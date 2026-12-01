import type { NextApiRequest, NextApiResponse } from 'next';

type Handler = (req: NextApiRequest, res: NextApiResponse) => unknown;

export interface InvokeOptions {
  method?: string;
  headers?: Record<string, string>;
  query?: Record<string, string>;
  body?: unknown;
}

export interface InvokeResult {
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
  headers: Record<string, unknown>;
}

export async function invoke(handler: Handler, options: InvokeOptions = {}): Promise<InvokeResult> {
  const headers = Object.fromEntries(
    Object.entries(options.headers || {}).map(([key, value]) => [key.toLowerCase(), value])
  );
  const req = {
    method: options.method || 'GET',
    headers,
    query: options.query || {},
    body: options.body,
    url: '/',
    socket: { remoteAddress: '127.0.0.1' },
  } as unknown as NextApiRequest;

  const result: InvokeResult = { status: 200, body: undefined, headers: {} };
  const res = {
    status(code: number) {
      result.status = code;
      return res;
    },
    json(body: unknown) {
      result.body = body;
      return res;
    },
    send(body: unknown) {
      result.body = body;
      return res;
    },
    end(body?: unknown) {
      if (body !== undefined) result.body = body;
      return res;
    },
    setHeader(name: string, value: unknown) {
      result.headers[name.toLowerCase()] = value;
      return res;
    },
    getHeader(name: string) {
      return result.headers[name.toLowerCase()];
    },
    get statusCode() {
      return result.status;
    },
    set statusCode(code: number) {
      result.status = code;
    },
  } as unknown as NextApiResponse;

  await handler(req, res);
  return result;
}

export function setCookies(result: InvokeResult): string[] {
  const value = result.headers['set-cookie'];
  if (value === undefined) return [];
  return Array.isArray(value) ? value.map(String) : [String(value)];
}
