-- Amanlintas: Pembatas laju (rate limit) lintas instance
-- Jalankan di Supabase Dashboard -> SQL Editor.
--
-- Pembatas in-memory di server hanya berlaku per proses; di serverless
-- (Vercel) tiap instance punya hitungan sendiri sehingga batas efektif bisa
-- berlipat. Tabel + fungsi ini menyimpan hitungan di database agar konsisten
-- di semua instance.
--
-- Fungsi memakai auth.uid() sebagai identitas, jadi klien tidak bisa memalsukan
-- pengguna lain. Hanya role authenticated yang boleh memanggil.

create table if not exists public.api_rate_limits (
  key text primary key,
  count integer not null default 0,
  reset_at timestamptz not null
);

create index if not exists api_rate_limits_reset_idx
  on public.api_rate_limits (reset_at);

alter table public.api_rate_limits enable row level security;

-- Tidak ada policy: akses hanya lewat fungsi security definer di bawah.
revoke all on table public.api_rate_limits from public, anon, authenticated;

create or replace function public.check_api_rate_limit(
  p_bucket text,
  p_max integer,
  p_window_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_key text;
  v_count integer;
  v_reset timestamptz;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  if p_bucket is null or p_bucket !~ '^[a-z0-9:_-]{1,64}$' then
    raise exception 'Invalid bucket';
  end if;

  if p_max is null or p_max < 1 or p_max > 10000 then
    raise exception 'Invalid max';
  end if;

  if p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'Invalid window';
  end if;

  v_key := v_user_id::text || ':' || p_bucket;

  insert into public.api_rate_limits as rl (key, count, reset_at)
  values (v_key, 1, now() + make_interval(secs => p_window_seconds))
  on conflict (key) do update
    set count = case when rl.reset_at <= now() then 1 else rl.count + 1 end,
        reset_at = case
          when rl.reset_at <= now() then now() + make_interval(secs => p_window_seconds)
          else rl.reset_at
        end
  returning rl.count, rl.reset_at into v_count, v_reset;

  -- Pembersihan oportunistik agar tabel tidak tumbuh tanpa batas.
  if random() < 0.02 then
    delete from public.api_rate_limits where reset_at < now() - interval '1 day';
  end if;

  return jsonb_build_object(
    'allowed', v_count <= p_max,
    'count', v_count,
    'remaining', greatest(p_max - v_count, 0),
    'retry_after_seconds', greatest(
      ceil(extract(epoch from (v_reset - now())))::integer,
      1
    )
  );
end;
$$;

revoke all on function public.check_api_rate_limit(text, integer, integer)
  from public, anon;
grant execute on function public.check_api_rate_limit(text, integer, integer)
  to authenticated;
