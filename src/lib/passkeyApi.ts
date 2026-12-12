import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';
import { getSupabaseAccessToken, supabase } from './supabase';

export interface PasskeyItem {
  id: string;
  device_label: string | null;
  created_at: string;
  last_used_at: string | null;
}

export function isPasskeySupported(): boolean {
  return typeof window !== 'undefined' && browserSupportsWebAuthn();
}

export async function listPasskeys(): Promise<PasskeyItem[]> {
  const token = await getSupabaseAccessToken();
  if (!token) return [];
  const res = await fetch('/api/passkeys', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { passkeys?: PasskeyItem[] };
  return Array.isArray(data.passkeys) ? data.passkeys : [];
}

export async function deletePasskey(id: string): Promise<boolean> {
  const token = await getSupabaseAccessToken();
  if (!token) return false;
  const res = await fetch(`/api/passkeys/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.ok;
}

export async function registerPasskey(deviceLabel?: string): Promise<void> {
  const token = await getSupabaseAccessToken();
  if (!token) {
    throw new Error('Silakan masuk terlebih dahulu.');
  }

  const optRes = await fetch('/api/passkeys/register/options', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });
  const optData = (await optRes.json().catch(() => ({}))) as {
    challengeId?: string;
    options?: Parameters<typeof startRegistration>[0]['optionsJSON'];
    error?: string;
  };
  if (!optRes.ok || !optData.challengeId || !optData.options) {
    throw new Error(optData.error || 'Gagal menyiapkan pendaftaran sidik jari.');
  }

  const attestation = await startRegistration({ optionsJSON: optData.options });

  const verifyRes = await fetch('/api/passkeys/register/verify', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      challengeId: optData.challengeId,
      response: attestation,
      deviceLabel: deviceLabel?.trim() || 'Perangkat ini',
    }),
  });
  const verifyData = (await verifyRes.json().catch(() => ({}))) as {
    verified?: boolean;
    error?: string;
  };
  if (!verifyRes.ok || !verifyData.verified) {
    throw new Error(verifyData.error || 'Gagal memverifikasi pendaftaran sidik jari.');
  }
}

export async function loginWithPasskey(email?: string): Promise<void> {
  if (!supabase) {
    throw new Error('Konfigurasi Supabase belum tersedia.');
  }

  const optRes = await fetch('/api/passkeys/login/options', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email?.trim() || undefined }),
  });
  const optData = (await optRes.json().catch(() => ({}))) as {
    challengeId?: string;
    options?: Parameters<typeof startAuthentication>[0]['optionsJSON'];
    error?: string;
  };
  if (!optRes.ok || !optData.challengeId || !optData.options) {
    throw new Error(optData.error || 'Gagal memulai login dengan sidik jari.');
  }

  const assertion = await startAuthentication({ optionsJSON: optData.options }).catch(
    (err: unknown) => {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' && email?.trim()) {
        throw new Error(
          'Passkey tidak ditemukan untuk akun ini, atau prompt dibatalkan. Coba lagi atau masuk dengan kata sandi.'
        );
      }
      throw err;
    }
  );

  const verifyRes = await fetch('/api/passkeys/login/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      challengeId: optData.challengeId,
      response: assertion,
    }),
  });
  const verifyData = (await verifyRes.json().catch(() => ({}))) as {
    tokenHash?: string;
    error?: string;
  };
  if (!verifyRes.ok || !verifyData.tokenHash) {
    throw new Error(verifyData.error || 'Verifikasi sidik jari gagal.');
  }

  const { error } = await supabase.auth.verifyOtp({
    token_hash: verifyData.tokenHash,
    type: 'magiclink',
  });
  if (error) {
    throw new Error('Gagal membuat sesi login. Silakan coba lagi.');
  }
}

