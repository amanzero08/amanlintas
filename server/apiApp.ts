import dotenv from 'dotenv';
import express from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type {
  AuthenticationResponseJSON,
  AuthenticatorTransport,
  RegistrationResponseJSON,
} from '@simplewebauthn/server';

dotenv.config({ path: '.env.local' });
dotenv.config();

interface BranchInput {
  depth: number;
  content: string;
  source: 'text' | 'voice';
}

interface SummarizeBody {
  ideaContent?: unknown;
  placeLabel?: unknown;
  capturedAt?: unknown;
  branches?: unknown;
}

interface WebAuthnCredentialRow {
  id: string;
  user_id: string;
  public_key: string;
  counter: number;
  transports: string[] | null;
  device_label: string | null;
  created_at: string;
  last_used_at: string | null;
}

const PLAN_AI_LIMITS = {
  free: 10,
  pro: 200,
} as const;

function getCurrentPeriodYm(): string {
  return new Date().toISOString().slice(0, 7);
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL)?.trim();
  const key = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY
  )?.trim();
  if (!url || !key) return null;
  return { url, key };
}

function getSupabaseAuthClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  return createClient(cfg.url, cfg.key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function getSupabaseUserClient(accessToken: string): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  return createClient(cfg.url, cfg.key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

function getSupabaseAdminClient(): SupabaseClient | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL)?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function getWebAuthnContext(req: express.Request): { origin: string; rpID: string } {
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  const forwardedProto =
    typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim()
      : 'https';
  const hostHeader =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : req.headers.host) || 'localhost:3000';

  const rawAppUrl = process.env.APP_URL?.trim().replace(/\/+$/, '');
  const fallbackOrigin =
    rawAppUrl && rawAppUrl !== 'MY_APP_URL'
      ? rawAppUrl
      : `${hostHeader.startsWith('localhost') || hostHeader.startsWith('127.0.0.1') ? 'http' : forwardedProto}://${hostHeader}`;

  const origin = originHeader || fallbackOrigin;
  let rpID = 'localhost';
  try {
    rpID = process.env.WEBAUTHN_RP_ID?.trim() || new URL(origin).hostname;
  } catch {
    rpID = 'localhost';
  }
  return { origin, rpID };
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

const requireSupabaseAuth: express.RequestHandler = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return res.status(401).json({ error: 'Silakan masuk terlebih dahulu untuk mengakses fitur ini.' });
  }

  const supabase = getSupabaseAuthClient();
  if (!supabase) {
    return res.status(503).json({ error: 'Layanan autentikasi server belum dikonfigurasi.' });
  }

  try {
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) {
      return res.status(401).json({ error: 'Sesi Anda telah berakhir. Silakan masuk kembali.' });
    }
    res.locals.userId = data.user.id;
    res.locals.userEmail = data.user.email ?? '';
    res.locals.accessToken = token;
    return next();
  } catch {
    return res.status(401).json({ error: 'Gagal memverifikasi sesi. Silakan masuk kembali.' });
  }
};

function createRateLimiter(maxRequests: number, windowMs: number): express.RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    const key =
      (typeof res.locals.userId === 'string' && res.locals.userId) ||
      req.ip ||
      req.socket.remoteAddress ||
      'unknown';
    const now = Date.now();
    const record = hits.get(key);
    if (!record || now >= record.resetAt) {
      if (hits.size > 2000) hits.clear();
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (record.count >= maxRequests) {
      return res.status(429).json({
        error: 'Terlalu banyak permintaan. Silakan tunggu sebentar sebelum mencoba lagi.',
      });
    }
    record.count += 1;
    return next();
  };
}

const geocodeCache = new Map<string, string | null>();

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  const summarizeLimiter = createRateLimiter(15, 60_000);
  const geocodeLimiter = createRateLimiter(30, 60_000);
  const passkeyLimiter = createRateLimiter(20, 60_000);

  app.get('/api/reverse-geocode', requireSupabaseAuth, geocodeLimiter, async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return res.status(400).json({ error: 'Koordinat tidak valid.' });
    }

    const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    if (geocodeCache.has(cacheKey)) {
      return res.json({ label: geocodeCache.get(cacheKey) ?? null });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat.toFixed(6)
      )}&lon=${encodeURIComponent(lng.toFixed(6))}&zoom=16&accept-language=id`;
      const upstream = await fetch(url, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Amanlintas/1.0 (https://amanlintas.app)',
        },
      });
      if (!upstream.ok) {
        return res.json({ label: null });
      }
      const data = (await upstream.json()) as {
        name?: string;
        address?: Record<string, string | undefined>;
      };
      const addr = data.address ?? {};
      const primary =
        data.name ||
        addr.neighbourhood ||
        addr.suburb ||
        addr.village ||
        addr.road ||
        addr.town ||
        addr.city_district;
      const secondary = addr.city || addr.town || addr.municipality || addr.county || addr.state;
      const label =
        primary && secondary && primary !== secondary
          ? `${primary}, ${secondary}`
          : primary || secondary || null;

      if (geocodeCache.size >= 500) {
        const oldestKey = geocodeCache.keys().next().value;
        if (oldestKey !== undefined) geocodeCache.delete(oldestKey);
      }
      geocodeCache.set(cacheKey, label);
      return res.json({ label });
    } catch {
      return res.json({ label: null });
    } finally {
      clearTimeout(timer);
    }
  });

  app.get('/api/ai-quota', requireSupabaseAuth, async (_req, res) => {
    const userId = String(res.locals.userId);
    const token = String(res.locals.accessToken);
    const supabaseUser = getSupabaseUserClient(token);
    if (!supabaseUser) {
      return res.status(503).json({ error: 'Layanan Supabase belum dikonfigurasi.' });
    }

    const periodYm = getCurrentPeriodYm();
    const [{ data: subRow }, { data: usageRow }] = await Promise.all([
      supabaseUser
        .from('user_subscriptions')
        .select('plan')
        .eq('user_id', userId)
        .maybeSingle(),
      supabaseUser
        .from('ai_usage')
        .select('summary_count')
        .eq('user_id', userId)
        .eq('period_ym', periodYm)
        .maybeSingle(),
    ]);

    const plan = subRow?.plan === 'pro' ? 'pro' : 'free';
    const limit = PLAN_AI_LIMITS[plan];
    const used = typeof usageRow?.summary_count === 'number' ? usageRow.summary_count : 0;

    return res.json({
      plan,
      used,
      limit,
      remaining: Math.max(limit - used, 0),
      periodYm,
    });
  });

  app.post('/api/summarize-idea', requireSupabaseAuth, summarizeLimiter, async (req, res) => {
    const body = (req.body ?? {}) as SummarizeBody;
    const ideaContent = sanitizeText(body.ideaContent, 6000);
    if (!ideaContent) {
      return res.status(400).json({ error: 'Isi ide tidak boleh kosong.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Fitur ringkasan AI belum aktif karena GEMINI_API_KEY belum tersedia di Settings > Secrets.',
      });
    }

    const supabaseUser = getSupabaseUserClient(String(res.locals.accessToken));
    if (!supabaseUser) {
      return res.status(503).json({ error: 'Layanan autentikasi server belum dikonfigurasi.' });
    }

    const { data: rpcData, error: rpcError } = await supabaseUser.rpc('consume_ai_summary_quota');
    if (rpcError || !rpcData) {
      console.error('AI quota RPC error:', rpcError?.message);
      return res.status(503).json({
        error: 'Layanan kuota AI belum siap. Pastikan skema ai_usage sudah dijalankan di Supabase.',
      });
    }

    const quotaRecord = rpcData as {
      allowed?: boolean;
      plan?: string;
      used?: number;
      limit?: number;
      remaining?: number;
      period_ym?: string;
    };

    const quota = {
      plan: quotaRecord.plan === 'pro' ? ('pro' as const) : ('free' as const),
      used: typeof quotaRecord.used === 'number' ? quotaRecord.used : 0,
      limit: typeof quotaRecord.limit === 'number' ? quotaRecord.limit : PLAN_AI_LIMITS.free,
      remaining: typeof quotaRecord.remaining === 'number' ? quotaRecord.remaining : 0,
      periodYm: typeof quotaRecord.period_ym === 'string' ? quotaRecord.period_ym : getCurrentPeriodYm(),
    };

    if (!quotaRecord.allowed) {
      return res.status(429).json({
        error: `Kuota ringkasan AI bulan ini sudah habis (${quota.used}/${quota.limit} untuk paket ${
          quota.plan === 'pro' ? 'Pro' : 'Gratis'
        }).`,
        quota,
      });
    }

    const placeLabel = sanitizeText(body.placeLabel, 200);
    const rawBranches = Array.isArray(body.branches) ? body.branches.slice(0, 60) : [];
    const branches: BranchInput[] = rawBranches
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const rec = item as Record<string, unknown>;
        const content = sanitizeText(rec.content, 1500);
        if (!content) return null;
        const depth = typeof rec.depth === 'number' && rec.depth >= 1 ? Math.min(rec.depth, 10) : 1;
        const source = rec.source === 'voice' ? 'voice' : 'text';
        return { depth, content, source };
      })
      .filter((b): b is BranchInput => b !== null);

    const branchLines =
      branches.length > 0
        ? branches
            .map((b) => `${'  '.repeat(b.depth - 1)}- [${b.source === 'voice' ? 'Suara' : 'Teks'}] ${b.content}`)
            .join('\n')
        : '(Belum ada pemikiran turunan)';

    const promptParts = [
      `Ide utama:\n${ideaContent}`,
      placeLabel ? `Konteks lokasi: ${placeLabel}` : '',
      `Cabang pemikiran turunan:\n${branchLines}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const callModel = async (model: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite') => {
      return await ai.models.generateContent({
        model,
        contents: promptParts,
        config: {
          ...(model === 'gemini-4-hydrogen'
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          systemInstruction:
            'Anda adalah asisten perangkum catatan untuk aplikasi Amanlintas. Tugas Anda merangkum satu ide utama beserta cabang pemikiran turunannya ke dalam bahasa Indonesia yang tenang, jernih, ringkas, dan setia pada isi catatan pengguna tanpa mengada-ada. Gunakan sapaan netral dan langsung ke inti gagasan.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              ringkasan: {
                type: Type.STRING,
                description: 'Ringkasan padat 1 sampai 2 kalimat mengenai inti ide dan turunannya.',
              },
              poinKunci: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '2 sampai 4 poin kunci singkat yang tersaring dari ide dan cabang pemikiran.',
              },
              langkahBerikutnya: {
                type: Type.STRING,
                description: '1 saran langkah konkret yang ringan untuk menindaklanjuti atau menguji ide ini.',
              },
            },
            required: ['ringkasan', 'poinKunci', 'langkahBerikutnya'],
          },
        },
      });
    };

    const isTransientError = (err: unknown): boolean => {
      const status = (err as { status?: number })?.status;
      const msg = err instanceof Error ? err.message : String(err);
      return (
        status === 503 ||
        status === 500 ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('high demand')
      );
    };

    try {
      let response;
      try {
        response = await callModel('gemini-4-hydrogen');
      } catch (firstErr) {
        if (!isTransientError(firstErr)) {
          throw firstErr;
        }
        await new Promise((r) => setTimeout(r, 600));
        try {
          response = await callModel('gemini-4-hydrogen');
        } catch (secondErr) {
          if (!isTransientError(secondErr)) {
            throw secondErr;
          }
          response = await callModel('gemini-3.1-flash-lite');
        }
      }

      const rawText = (response.text ?? '{}')
        .trim()
        .replace(/^```json\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      const parsed = JSON.parse(rawText) as {
        ringkasan?: unknown;
        poinKunci?: unknown;
        langkahBerikutnya?: unknown;
      };

      const ringkasan = sanitizeText(parsed.ringkasan, 1000);
      const poinKunci = Array.isArray(parsed.poinKunci)
        ? parsed.poinKunci
            .map((p) => sanitizeText(p, 300))
            .filter(Boolean)
            .slice(0, 5)
        : [];
      const langkahBerikutnya = sanitizeText(parsed.langkahBerikutnya, 500);

      if (!ringkasan) {
        return res.status(502).json({ error: 'Model tidak mengembalikan ringkasan yang valid.' });
      }

      return res.json({
        ringkasan,
        poinKunci,
        langkahBerikutnya,
        generatedAt: new Date().toISOString(),
        quota,
      });
    } catch (err: unknown) {
      const statusCode = (err as { status?: number })?.status;
      const message = err instanceof Error ? err.message : 'Gagal menghubungi layanan AI.';
      console.error('Summarize API error:', statusCode, message);

      const status =
        statusCode === 403 || message.includes('403') || message.includes('PERMISSION_DENIED')
          ? 403
          : statusCode === 429 || message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
            ? 429
            : statusCode === 503 || message.includes('503') || message.includes('UNAVAILABLE')
              ? 503
              : 502;
      return res.status(status).json({
        error:
          status === 403
            ? 'Akses Gemini API ditolak. Periksa API key pada Settings > Secrets.'
            : status === 429
              ? 'Batas pemakaian Gemini API sementara tercapai. Coba beberapa saat lagi.'
              : status === 503
                ? 'Layanan AI sedang sangat sibuk. Silakan coba beberapa saat lagi.'
                : 'Gagal merangkum ide saat ini. Silakan coba lagi.',
      });
    }
  });

  // --- Passkey (WebAuthn) Routes ---

  app.get('/api/passkeys', requireSupabaseAuth, async (_req, res) => {
    const supabaseAdmin = getSupabaseAdminClient();
    if (!supabaseAdmin) {
      return res.status(503).json({ error: 'SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server.' });
    }
    const userId = String(res.locals.userId);
    const { data, error } = await supabaseAdmin
      .from('webauthn_credentials')
      .select('id, device_label, created_at, last_used_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      return res.status(500).json({ error: 'Gagal memuat daftar sidik jari/passkey.' });
    }
    return res.json({ passkeys: data ?? [] });
  });

  app.delete('/api/passkeys/:id', requireSupabaseAuth, async (req, res) => {
    const supabaseAdmin = getSupabaseAdminClient();
    if (!supabaseAdmin) {
      return res.status(503).json({ error: 'SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server.' });
    }
    const userId = String(res.locals.userId);
    const credId = String(req.params.id || '').trim();
    if (!credId) {
      return res.status(400).json({ error: 'ID passkey tidak valid.' });
    }
    const { error } = await supabaseAdmin
      .from('webauthn_credentials')
      .delete()
      .eq('id', credId)
      .eq('user_id', userId);

    if (error) {
      return res.status(500).json({ error: 'Gagal menghapus passkey.' });
    }
    return res.json({ deleted: true });
  });

  app.post('/api/passkeys/register/options', requireSupabaseAuth, passkeyLimiter, async (req, res) => {
    const supabaseAdmin = getSupabaseAdminClient();
    if (!supabaseAdmin) {
      return res.status(503).json({ error: 'SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server.' });
    }

    const userId = String(res.locals.userId);
    const userEmail = String(res.locals.userEmail || 'pengguna@amanlintas.app');
    const { rpID } = getWebAuthnContext(req);

    const { data: existing } = await supabaseAdmin
      .from('webauthn_credentials')
      .select('id, transports')
      .eq('user_id', userId);

    const excludeCredentials = ((existing ?? []) as Pick<WebAuthnCredentialRow, 'id' | 'transports'>[]).map(
      (cred) => ({
        id: cred.id,
        transports: (cred.transports ?? undefined) as AuthenticatorTransport[] | undefined,
      })
    );

    const options = await generateRegistrationOptions({
      rpName: 'Amanlintas',
      rpID,
      userName: userEmail,
      userID: new TextEncoder().encode(userId),
      attestationType: 'none',
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'required',
        authenticatorAttachment: 'platform',
      },
      excludeCredentials,
    });

    const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
    const { data: challengeRow, error: chErr } = await supabaseAdmin
      .from('webauthn_challenges')
      .insert({
        challenge: options.challenge,
        user_id: userId,
        email: userEmail,
        purpose: 'register',
        expires_at: expiresAt,
      })
      .select('id')
      .single();

    if (chErr || !challengeRow) {
      return res.status(500).json({ error: 'Gagal menyiapkan tantangan registrasi passkey.' });
    }

    return res.json({ challengeId: challengeRow.id, options });
  });

  app.post('/api/passkeys/register/verify', requireSupabaseAuth, passkeyLimiter, async (req, res) => {
    const supabaseAdmin = getSupabaseAdminClient();
    if (!supabaseAdmin) {
      return res.status(503).json({ error: 'SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server.' });
    }

    const userId = String(res.locals.userId);
    const body = (req.body ?? {}) as {
      challengeId?: unknown;
      response?: RegistrationResponseJSON;
      deviceLabel?: unknown;
    };
    const challengeId = typeof body.challengeId === 'string' ? body.challengeId.trim() : '';
    const deviceLabel = sanitizeText(body.deviceLabel, 80) || 'Perangkat ini';
    if (!challengeId || !body.response) {
      return res.status(400).json({ error: 'Data registrasi passkey tidak lengkap.' });
    }

    const { data: challengeRow } = await supabaseAdmin
      .from('webauthn_challenges')
      .select('*')
      .eq('id', challengeId)
      .eq('user_id', userId)
      .eq('purpose', 'register')
      .maybeSingle();

    await supabaseAdmin.from('webauthn_challenges').delete().eq('id', challengeId);

    if (!challengeRow || new Date(challengeRow.expires_at).getTime() < Date.now()) {
      return res.status(400).json({ error: 'Sesi pendaftaran passkey kedaluwarsa. Silakan ulangi.' });
    }

    const { origin, rpID } = getWebAuthnContext(req);

    try {
      const verification = await verifyRegistrationResponse({
        response: body.response,
        expectedChallenge: challengeRow.challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: true,
      });

      if (!verification.verified || !verification.registrationInfo) {
        return res.status(400).json({ error: 'Verifikasi sidik jari/passkey gagal.' });
      }

      const { credential } = verification.registrationInfo;
      const publicKeyB64 = Buffer.from(credential.publicKey).toString('base64url');

      const { error: insertErr } = await supabaseAdmin.from('webauthn_credentials').upsert(
        {
          id: credential.id,
          user_id: userId,
          public_key: publicKeyB64,
          counter: credential.counter,
          transports: credential.transports ?? null,
          device_label: deviceLabel,
        },
        { onConflict: 'id' }
      );

      if (insertErr) {
        return res.status(500).json({ error: 'Gagal menyimpan passkey ke database.' });
      }

      return res.json({ verified: true });
    } catch (err) {
      console.error('Passkey register verify error:', err);
      return res.status(400).json({ error: 'Verifikasi passkey tidak valid.' });
    }
  });

  app.post('/api/passkeys/login/options', passkeyLimiter, async (req, res) => {
    const supabaseAdmin = getSupabaseAdminClient();
    if (!supabaseAdmin) {
      return res.status(503).json({ error: 'SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server.' });
    }

    const body = (req.body ?? {}) as { email?: unknown };
    const email = sanitizeText(body.email, 200).toLowerCase();
    const { rpID } = getWebAuthnContext(req);

    let allowCredentials: { id: string; transports?: AuthenticatorTransport[] }[] | undefined;
    let targetUserId: string | null = null;

    if (email) {
      const { data: usersPage } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      const matchedUser = usersPage?.users.find((u) => u.email?.toLowerCase() === email);
      if (!matchedUser) {
        return res.status(404).json({ error: 'Belum ada sidik jari/passkey terdaftar untuk email ini.' });
      }
      targetUserId = matchedUser.id;
      const { data: creds } = await supabaseAdmin
        .from('webauthn_credentials')
        .select('id, transports')
        .eq('user_id', matchedUser.id);

      if (!creds || creds.length === 0) {
        return res.status(404).json({ error: 'Belum ada sidik jari/passkey terdaftar untuk akun ini.' });
      }
      allowCredentials = (creds as Pick<WebAuthnCredentialRow, 'id' | 'transports'>[]).map((c) => ({
        id: c.id,
        transports: (c.transports ?? undefined) as AuthenticatorTransport[] | undefined,
      }));
    }

    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: 'required',
      allowCredentials,
    });

    const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
    const { data: challengeRow, error: chErr } = await supabaseAdmin
      .from('webauthn_challenges')
      .insert({
        challenge: options.challenge,
        user_id: targetUserId,
        email: email || null,
        purpose: 'authenticate',
        expires_at: expiresAt,
      })
      .select('id')
      .single();

    if (chErr || !challengeRow) {
      return res.status(500).json({ error: 'Gagal menyiapkan tantangan login passkey.' });
    }

    return res.json({ challengeId: challengeRow.id, options });
  });

  app.post('/api/passkeys/login/verify', passkeyLimiter, async (req, res) => {
    const supabaseAdmin = getSupabaseAdminClient();
    if (!supabaseAdmin) {
      return res.status(503).json({ error: 'SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server.' });
    }

    const body = (req.body ?? {}) as {
      challengeId?: unknown;
      response?: AuthenticationResponseJSON;
    };
    const challengeId = typeof body.challengeId === 'string' ? body.challengeId.trim() : '';
    if (!challengeId || !body.response?.id) {
      return res.status(400).json({ error: 'Respons passkey tidak lengkap.' });
    }

    const { data: challengeRow } = await supabaseAdmin
      .from('webauthn_challenges')
      .select('*')
      .eq('id', challengeId)
      .eq('purpose', 'authenticate')
      .maybeSingle();

    await supabaseAdmin.from('webauthn_challenges').delete().eq('id', challengeId);

    if (!challengeRow || new Date(challengeRow.expires_at).getTime() < Date.now()) {
      return res.status(400).json({ error: 'Sesi login passkey kedaluwarsa. Silakan coba lagi.' });
    }

    const { data: credRow } = await supabaseAdmin
      .from('webauthn_credentials')
      .select('*')
      .eq('id', body.response.id)
      .maybeSingle();

    if (!credRow) {
      return res.status(401).json({ error: 'Passkey tidak dikenali.' });
    }

    const cred = credRow as WebAuthnCredentialRow;
    if (challengeRow.user_id && challengeRow.user_id !== cred.user_id) {
      return res.status(401).json({ error: 'Passkey tidak cocok dengan akun yang diminta.' });
    }

    const { origin, rpID } = getWebAuthnContext(req);

    try {
      const verification = await verifyAuthenticationResponse({
        response: body.response,
        expectedChallenge: challengeRow.challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        credential: {
          id: cred.id,
          publicKey: new Uint8Array(Buffer.from(cred.public_key, 'base64url')),
          counter: Number(cred.counter) || 0,
          transports: (cred.transports ?? undefined) as AuthenticatorTransport[] | undefined,
        },
        requireUserVerification: true,
      });

      if (!verification.verified) {
        return res.status(401).json({ error: 'Verifikasi sidik jari/passkey gagal.' });
      }

      await supabaseAdmin
        .from('webauthn_credentials')
        .update({
          counter: verification.authenticationInfo.newCounter,
          last_used_at: new Date().toISOString(),
        })
        .eq('id', cred.id);

      const { data: userRes, error: userErr } = await supabaseAdmin.auth.admin.getUserById(cred.user_id);
      const email = userRes.user?.email;
      if (userErr || !email) {
        return res.status(401).json({ error: 'Akun pengguna tidak ditemukan.' });
      }

      const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
        type: 'magiclink',
        email,
      });

      const tokenHash = linkData?.properties?.hashed_token;
      if (linkErr || !tokenHash) {
        return res.status(500).json({ error: 'Gagal membuat sesi login passkey.' });
      }

      return res.json({ tokenHash, email });
    } catch (err) {
      console.error('Passkey login verify error:', err);
      return res.status(401).json({ error: 'Gagal memverifikasi sidik jari/passkey.' });
    }
  });

  return app;
}
