import { describe, expect, it, vi } from 'vitest';
import status from '@/pages/api/auth/siwf/status';
import { SIWF_COOKIE } from '@/lib/auth/siwf';
import { encodeSigned } from '@/lib/auth/session';
import { invoke } from '../helpers/http';

vi.mock('@/lib/auth/siwf', async () => {
  const actual = await vi.importActual<typeof import('@/lib/auth/siwf')>('@/lib/auth/siwf');
  return {
    ...actual,
    getSiwfChannelStatus: vi.fn(async () => {
      throw new Error('Relay status failed with 502');
    }),
  };
});

describe('POST /api/auth/siwf/status', () => {
  it('stays pending when the Farcaster relay is down instead of failing the poll', async () => {
    const exp = Math.floor(Date.now() / 1000) + 600;
    const value = encodeSigned('siwf', { channelToken: 'channel', nonce: 'nonce', exp });
    const res = await invoke(status, {
      method: 'POST',
      headers: { cookie: `${SIWF_COOKIE}=${value}` },
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { state: 'pending' } });
  });
});
