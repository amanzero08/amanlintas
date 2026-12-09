-- Amanlintas: Tambah kolom avatar_tone pada user_settings
-- Jalankan di Supabase Dashboard -> SQL Editor

alter table public.user_settings
  add column if not exists avatar_tone text not null default 'indigo'
  check (avatar_tone in ('indigo', 'mint', 'slate', 'subtle', 'success'));

