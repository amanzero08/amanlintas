-- Amanlintas: Kolom email pada webauthn_credentials
-- Jalankan di Supabase Dashboard -> SQL Editor SEBELUM memakai versi klien/server baru.
--
-- Tujuan:
-- 1. Login passkey mencari kredensial langsung lewat email (index), tanpa
--    memindai auth.users (listUsers hanya melihat 1000 user pertama).
-- 2. Respons login options dibuat seragam sehingga tidak bisa dipakai untuk
--    menebak apakah sebuah email terdaftar.

alter table public.webauthn_credentials
  add column if not exists email text null;

-- Backfill dari auth.users untuk kredensial yang sudah ada.
update public.webauthn_credentials c
set email = lower(u.email)
from auth.users u
where c.user_id = u.id
  and c.email is null
  and u.email is not null;

create index if not exists webauthn_credentials_email_idx
  on public.webauthn_credentials (email);
