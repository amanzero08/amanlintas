-- Amanlintas: Refund kuota ringkasan AI saat pemanggilan Gemini gagal
-- Jalankan di Supabase Dashboard -> SQL Editor.
--
-- Alur server: consume_ai_summary_quota() dipanggil SEBELUM memanggil Gemini
-- (agar atomik terhadap request paralel). Jika Gemini error/timeout atau
-- respons tidak valid, server memanggil fungsi ini untuk mengembalikan kuota.
--
-- p_period_ym dikirim dari respons consume agar refund tetap tepat meskipun
-- terjadi pergantian bulan di tengah proses.

create or replace function public.refund_ai_summary_quota(p_period_ym text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_period text := coalesce(
    nullif(trim(p_period_ym), ''),
    to_char(now() at time zone 'utc', 'YYYY-MM')
  );
  v_used integer;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  if v_period !~ '^[0-9]{4}-[0-9]{2}$' then
    raise exception 'Invalid period';
  end if;

  update public.ai_usage
  set summary_count = greatest(summary_count - 1, 0),
      updated_at = now()
  where user_id = v_user_id
    and period_ym = v_period
  returning summary_count into v_used;

  return jsonb_build_object(
    'period_ym', v_period,
    'summary_count', coalesce(v_used, 0)
  );
end;
$$;

revoke all on function public.refund_ai_summary_quota(text) from public, anon;
grant execute on function public.refund_ai_summary_quota(text) to authenticated;
