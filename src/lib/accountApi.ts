import { getSupabaseAccessToken } from './supabase';

export class DeleteAccountError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DeleteAccountError';
  }
}

/**
 * Menghapus akun beserta seluruh datanya di server. Konfirmasi "HAPUS"
 * divalidasi ulang di server agar tidak bisa dipicu lewat request tak sengaja.
 */
export async function deleteAccount(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new DeleteAccountError(
      'Anda sedang offline. Sambungkan internet untuk menghapus akun.'
    );
  }

  const token = await getSupabaseAccessToken();
  if (!token) {
    throw new DeleteAccountError('Sesi Anda sudah berakhir. Silakan masuk kembali.');
  }

  let response: Response;
  try {
    response = await fetch('/api/account/delete', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ confirm: 'HAPUS' }),
    });
  } catch {
    throw new DeleteAccountError('Tidak dapat menghubungi server. Periksa koneksi Anda.');
  }

  if (response.ok) return;

  let message = 'Gagal menghapus akun. Silakan coba lagi beberapa saat lagi.';
  try {
    const data = (await response.json()) as { error?: string };
    if (typeof data.error === 'string' && data.error.trim()) {
      message = data.error;
    }
  } catch {
    // Abaikan body yang bukan JSON.
  }
  throw new DeleteAccountError(message);
}
