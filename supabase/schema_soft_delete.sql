-- Amanlintas: Tombstone untuk sinkronisasi penghapusan antar-perangkat
-- Jalankan di Supabase Dashboard -> SQL Editor SEBELUM memakai versi klien baru.
--
-- Dengan kolom ini, "hapus" tidak lagi menghapus baris secara permanen.
-- Baris diberi deleted_at sehingga perangkat lain tidak meng-upload ulang
-- ide yang sudah dihapus (resurrection).
--
-- Catatan: penghapusan permanen lama (sebelum migrasi) tidak dapat dipulihkan.

alter table public.ideas
  add column if not exists deleted_at timestamptz null;

create index if not exists ideas_user_deleted_idx
  on public.ideas (user_id, deleted_at);

-- Opsional (pemeliharaan): hapus tombstone yang sudah lebih dari 90 hari.
-- Jalankan manual atau lewat cron, jangan otomatis di klien.
-- delete from public.ideas
-- where deleted_at is not null
--   and deleted_at < now() - interval '90 days';
