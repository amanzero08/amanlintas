-- Amanlintas AI Usage Quota & Subscription Plans
-- Jalankan di Supabase Dashboard -> SQL Editor

create table if not exists public.user_subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  updated_at timestamptz not null default now()
);

alter table public.user_subscriptions enable row level security;

create policy "Users can view their own subscription"
  on public.user_subscriptions for select
  to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  period_ym text not null,
  summary_count integer not null default 0 check (summary_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, period_ym)
);

alter table public.ai_usage enable row level security;

create policy "Users can view their own ai usage"
  on public.ai_usage for select
  to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.consume_ai_summary_quota()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_period text := to_char(now() at time zone 'utc', 'YYYY-MM');
  v_plan text := 'free';
  v_limit integer := 10;
  v_used integer := 0;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  select plan into v_plan
  from public.user_subscriptions
  where user_id = v_user_id;

  if v_plan is null then
    v_plan := 'free';
  end if;

  v_limit := case when v_plan = 'pro' then 200 else 10 end;

  insert into public.ai_usage (user_id, period_ym, summary_count, updated_at)
  values (v_user_id, v_period, 0, now())
  on conflict (user_id, period_ym) do nothing;

  update public.ai_usage
  set summary_count = summary_count + 1,
      updated_at = now()
  where user_id = v_user_id
    and period_ym = v_period
    and summary_count < v_limit
  returning summary_count into v_used;

  if not found then
    select summary_count into v_used
    from public.ai_usage
    where user_id = v_user_id
      and period_ym = v_period;

    return jsonb_build_object(
      'allowed', false,
      'plan', v_plan,
      'used', coalesce(v_used, v_limit),
      'limit', v_limit,
      'remaining', 0,
      'period_ym', v_period
    );
  end if;

  return jsonb_build_object(
    'allowed', true,
    'plan', v_plan,
    'used', v_used,
    'limit', v_limit,
    'remaining', greatest(v_limit - v_used, 0),
    'period_ym', v_period
  );
end;
$$;

revoke all on function public.consume_ai_summary_quota() from public, anon;
grant execute on function public.consume_ai_summary_quota() to authenticated;

-- Refund dipakai server jika pemanggilan AI gagal setelah kuota terpotong.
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

