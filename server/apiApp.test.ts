import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetUser = vi.fn();
const mockDeleteUser = vi.fn();
const mockRpc = vi.fn();
const mockMaybeSingle = vi.fn();
const mockGenerateContent = vi.fn();

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => {
    const queryChain = {
      select: vi.fn(() => queryChain),
      eq: vi.fn(() => queryChain),
      maybeSingle: mockMaybeSingle,
    };
    return {
      auth: {
        getUser: mockGetUser,
        admin: {
          deleteUser: mockDeleteUser,
        },
      },
      from: vi.fn(() => queryChain),
      rpc: mockRpc,
    };
  }),
}));

vi.mock('@google/genai', async () => {
  const actual = await vi.importActual<typeof import('@google/genai')>('@google/genai');
  return {
    ...actual,
    GoogleGenAI: vi.fn().mockImplementation(function MockGoogleGenAI() {
      return {
        models: {
          generateContent: mockGenerateContent,
        },
      };
    }),
  };
});

import { createApiApp } from './apiApp';

describe('apiApp integration', () => {
  let server: Server;
  let baseUrl: string;
  const originalFetch = globalThis.fetch;

  beforeAll(async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    process.env.GEOCODE_BASE_URL = 'https://geocode.test';

    const app = createApiApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    globalThis.fetch = originalFetch;
    server.closeAllConnections?.();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.fetch = originalFetch;
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-123', email: 'user@example.com' } },
      error: null,
    });
    mockDeleteUser.mockResolvedValue({ error: null });
    mockRpc.mockImplementation(async (fn: string) => {
      if (fn === 'consume_ai_summary_quota') {
        return {
          data: {
            allowed: true,
            used: 1,
            limit: 10,
            remaining: 9,
            plan: 'free',
            period_ym: '2026-12',
          },
          error: null,
        };
      }
      if (fn === 'refund_ai_summary_quota') {
        return { data: null, error: null };
      }
      return { data: null, error: null };
    });
  });

  it('returns quota on GET /api/ai-quota when authenticated', async () => {
    const res = await originalFetch(`${baseUrl}/api/ai-quota`, {
      headers: { Authorization: 'Bearer valid-token' },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      plan: string;
      used: number;
      limit: number;
      remaining: number;
    };
    expect(body.plan).toBe('free');
    expect(body.limit).toBe(10);
  });

  it('requires auth on protected endpoints', async () => {
    const res = await originalFetch(`${baseUrl}/api/reverse-geocode?lat=-6.2&lng=106.8`);
    expect(res.status).toBe(401);
  });

  it('sets conservative security headers and hides the server signature', async () => {
    const res = await originalFetch(`${baseUrl}/api/ai-quota`);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(res.headers.get('permissions-policy')).toContain('geolocation=(self)');
    expect(res.headers.get('x-powered-by')).toBeNull();
  });

  it('validates coordinates and caches reverse-geocode responses', async () => {
    const badRes = await originalFetch(`${baseUrl}/api/reverse-geocode?lat=999&lng=106.8`, {
      headers: { Authorization: 'Bearer valid-token' },
    });
    expect(badRes.status).toBe(400);

    const upstreamMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          address: { suburb: 'Cipete Selatan', city: 'Jakarta Selatan' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('https://geocode.test/')) {
        return upstreamMock(url, init);
      }
      if (url.includes('/rest/v1/rpc/check_api_rate_limit')) {
        return new Response(JSON.stringify({ allowed: true, retry_after_seconds: 60 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    const first = await originalFetch(`${baseUrl}/api/reverse-geocode?lat=-6.2783&lng=106.8012`, {
      headers: { Authorization: 'Bearer valid-token' },
    });
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ label: 'Cipete Selatan, Jakarta Selatan' });
    expect(upstreamMock).toHaveBeenCalledTimes(1);

    // Second call with same 4-decimal coordinates hits TTL cache
    const second = await originalFetch(`${baseUrl}/api/reverse-geocode?lat=-6.27831&lng=106.80121`, {
      headers: { Authorization: 'Bearer valid-token' },
    });
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ label: 'Cipete Selatan, Jakarta Selatan' });
    expect(upstreamMock).toHaveBeenCalledTimes(1);
  });

  it('validates confirmation and deletes user on POST /api/account/delete', async () => {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/rest/v1/rpc/check_api_rate_limit')) {
        return new Response(JSON.stringify({ allowed: true, retry_after_seconds: 60 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    const bad = await originalFetch(`${baseUrl}/api/account/delete`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ confirm: 'NOPE' }),
    });
    expect(bad.status).toBe(400);
    expect(mockDeleteUser).not.toHaveBeenCalled();

    const ok = await originalFetch(`${baseUrl}/api/account/delete`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ confirm: 'HAPUS' }),
    });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true });
    expect(mockDeleteUser).toHaveBeenCalledWith('user-123');
  });

  it('summarizes idea and refunds quota if Gemini fails', async () => {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/rest/v1/rpc/check_api_rate_limit')) {
        return new Response(JSON.stringify({ allowed: true, retry_after_seconds: 60 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        ringkasan: 'Aplikasi peminjaman buku antar-tetangga.',
        poinKunci: ['Foto sampul buku', 'Pinjam 2 minggu tanpa ongkir'],
        langkahBerikutnya: 'Buat formulir uji coba.',
      }),
    });

    const okRes = await originalFetch(`${baseUrl}/api/summarize-idea`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ideaContent: 'Aplikasi tukar buku tetangga' }),
    });
    expect(okRes.status).toBe(200);
    const okBody = (await okRes.json()) as {
      ringkasan: string;
      poinKunci: string[];
      langkahBerikutnya: string;
    };
    expect(okBody.ringkasan).toBe('Aplikasi peminjaman buku antar-tetangga.');
    expect(mockRpc).toHaveBeenCalledWith('consume_ai_summary_quota');
    expect(mockRpc).not.toHaveBeenCalledWith('refund_ai_summary_quota', expect.any(Object));

    // Now simulate Gemini failure -> must refund quota
    mockGenerateContent.mockRejectedValue(new Error('Gemini unavailable'));
    const failRes = await originalFetch(`${baseUrl}/api/summarize-idea`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ideaContent: 'Ide lain' }),
    });
    expect(failRes.status).toBe(502);
    expect(mockRpc).toHaveBeenCalledWith('refund_ai_summary_quota', expect.any(Object));
  });
});
