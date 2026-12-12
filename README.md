# Amanlintas

> **Setiap ide layak diselamatkan.**
> Aplikasi catatan kilat (*offline-first PWA*) untuk menangkap ide lewat teks atau suara, lengkap dengan konteks waktu, lokasi opsional, pohon pemikiran multi-level, sinkronisasi cloud, passkey, dan ringkasan AI.

## Fitur Utama

- **Tangkap Seketika (Teks & Suara):** Catat ide dalam satu ketukan dengan Web Speech API (*speech-to-text*) dan dukungan penuh offline (IndexedDB + *sync outbox* dengan *tombstone*).
- **Pohon Pemikiran Multi-Level:** Kembangkan ide utama menjadi cabang dan sub-cabang pemikiran tanpa batas kedalaman, lengkap dengan navigasi *breadcrumb* dan ringkasan AI (Google Gemini).
- **Privasi & Lokasi Opsional:** GPS nonaktif secara bawaan dan dapat diaktifkan per catatan atau secara global. Koordinat dapat diubah menjadi nama tempat melalui endpoint reverse-geocode (Nominatim atau penyedia kompatibel yang di-host sendiri) dengan *TTL cache*.
- **Autentikasi & Keamanan:** Login email/password atau *Magic Link* via Supabase Auth, dukungan Passkey / WebAuthn (`WEBAUTHN_ORIGIN` dari env), pembatasan laju (*rate limiting*) lintas instance, serta fitur **Hapus Akun Permanen**.

## Prasyarat

- Node.js 20+ (disarankan Node 22)
- Proyek [Supabase](https://supabase.com) (Auth, Postgres, RLS)
- Kunci API [Google Gemini](https://aistudio.google.com/) untuk fitur *Rangkum AI*

## Setup Lokal

1. **Instal dependensi:**
   ```bash
   npm install
   ```

2. **Konfigurasi environment:**
   Salin `.env.example` menjadi `.env.local` dan isi kredensial yang diperlukan:
   - `VITE_SUPABASE_URL` & `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (khusus backend, untuk Passkey & Hapus Akun)
   - `GEMINI_API_KEY`
   - `WEBAUTHN_ORIGIN` & `WEBAUTHN_RP_ID` (wajib untuk produksi)
   - Opsional: `GEOCODE_BASE_URL`, `GEOCODE_API_KEY`, `NOMINATIM_USER_AGENT`, `NOMINATIM_EMAIL`

3. **Siapkan skema Supabase:**
   Jalankan file SQL di **Supabase Dashboard → SQL Editor** secara berurutan.

   Untuk **database baru**:
   1. `supabase/schema.sql` — tabel `ideas` & `user_settings`, RLS, integritas pohon, tombstone.
   2. `supabase/schema_ai_usage.sql` — kuota ringkasan AI, langganan, dan fungsi refund.
   3. `supabase/schema_passkeys.sql` — kredensial & tantangan WebAuthn.
   4. `supabase/schema_rate_limit.sql` — pembatas laju lintas instance.
   5. `supabase/schema_avatar_tone.sql` — kolom `avatar_tone`.

   Untuk **database yang sudah berjalan**, jalankan migrasi yang belum pernah
   dijalankan (cukup sekali; skrip baseline tidak semuanya idempoten):
   `schema_ideas_parent.sql` → `schema_soft_delete.sql` → `schema_ai_usage.sql` →
   `schema_ai_quota_refund.sql` → `schema_passkeys.sql` → `schema_passkey_email.sql` →
   `schema_rate_limit.sql` → `schema_avatar_tone.sql`.

   Rincian dan catatan urutan ada di [`supabase/README.md`](supabase/README.md).

4. **Jalankan server pengembangan:**
   ```bash
   npm run dev
   ```

## Skrip yang Tersedia

| Perintah | Deskripsi |
| --- | --- |
| `npm run dev` | Menjalankan server Express + Vite HMR di mode development |
| `npm run build` | Membangun bundle produksi (`dist/`) termasuk Service Worker PWA |
| `npm start` | Menjalankan server produksi (`NODE_ENV=production`) |
| `npm run lint` | Pemeriksaan tipe TypeScript (`tsc --noEmit`) |
| `npm test` | Menjalankan unit test (`ideaTree`, `storage`) dan integrasi API (`server/apiApp`) |
| `npm run check:gemini` | Memverifikasi ketersediaan model Gemini yang dikonfigurasi |

## Pengujian & CI

Pipeline CI di [`.github/workflows/ci.yml`](.github/workflows/ci.yml) menjalankan `npm run lint`, `npm test`, dan `npm run build` pada setiap *push* dan *pull request* ke `main`.
