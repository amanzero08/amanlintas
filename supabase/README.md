# Skema Supabase Amanlintas

Jalankan skrip di **Supabase Dashboard → SQL Editor**. Tidak ada CLI/migrasi
otomatis; urutan di bawah penting agar foreign key dan fungsi tersedia.

## Database baru (instalasi bersih)

| Urutan | Berkas | Isi |
| --- | --- | --- |
| 1 | `schema.sql` | Tabel `ideas` & `user_settings`, RLS, foreign key + trigger integritas pohon, kolom `deleted_at` (tombstone) |
| 2 | `schema_ai_usage.sql` | `user_subscriptions`, `ai_usage`, RPC kuota & refund |
| 3 | `schema_passkeys.sql` | `webauthn_credentials`, `webauthn_challenges` (akses hanya lewat backend) |
| 4 | `schema_rate_limit.sql` | `api_rate_limits` + RPC `check_api_rate_limit` |
| 5 | `schema_avatar_tone.sql` | Kolom `avatar_tone` pada `user_settings` |

Setelah itu, isi environment:

- `VITE_SUPABASE_URL` dan `VITE_SUPABASE_PUBLISHABLE_KEY` (klien)
- `SUPABASE_SERVICE_ROLE_KEY` (backend: passkey, hapus akun, rate limit lintas instance)
- `WEBAUTHN_ORIGIN` persis origin produksi, mis. `https://amanlintas.app`
- opsional `WEBAUTHN_RP_ID` (default: hostname dari origin)

Tanpa `SUPABASE_SERVICE_ROLE_KEY`, endpoint passkey dan hapus akun akan
mengembalikan `503`, sedangkan tanpa `WEBAUTHN_ORIGIN` passkey akan gagal di
produksi.

## Database yang sudah berjalan

Jalankan migrasi yang belum pernah dieksekusi, berurutan:

1. `schema_ideas_parent.sql` — bersihkan relasi lintas-user, pasang FK, trigger anti-siklus.
2. `schema_soft_delete.sql` — kolom `deleted_at` + indeks tombstone.
3. `schema_ai_usage.sql` — tabel kuota & langganan.
4. `schema_ai_quota_refund.sql` — fungsi refund (opsional jika `schema_ai_usage.sql` sudah memuatnya).
5. `schema_passkeys.sql` — tabel passkey.
6. `schema_passkey_email.sql` — kolom `email` + backfill + indeks lookup.
7. `schema_rate_limit.sql` — pembatas lintas instance.
8. `schema_avatar_tone.sql` — kolom warna avatar.

Catatan:

- `schema.sql`, `schema_ai_usage.sql`, dan `schema_passkeys.sql` membuat policy
  RLS dengan `create policy`; **jangan dijalankan ulang** pada database yang
  sudah punya policy tersebut. Gunakan migrasi di atas untuk database lama.
- `schema_soft_delete.sql` hanya menambah kolom/indeks, aman diulang.
- Tombstone (`deleted_at`) sengaja disimpan agar ide yang dihapus tidak
  "bangkit" dari perangkat lain. Pembersihan manual opsional ada di komentar
  `schema_soft_delete.sql` (disarankan setelah 90 hari).
- Semua akses passkey dan hapus akun memakai `service_role` di backend. Jangan
  pernah menaruh key tersebut di variabel berawalan `VITE_`.
