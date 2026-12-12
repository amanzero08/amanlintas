-- Amanlintas Supabase Schema & Row Level Security (RLS)
-- Jalankan di Supabase Dashboard -> SQL Editor

create table if not exists public.ideas (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  parent_id uuid null references public.ideas (id) on delete cascade,
  content text not null,
  source text not null check (source in ('text', 'voice')),
  captured_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  lat double precision null,
  lng double precision null,
  accuracy_m integer null,
  place_label text null,
  ai_summary jsonb null,
  deleted_at timestamptz null
);

create index if not exists ideas_user_captured_idx
  on public.ideas (user_id, captured_at desc);

create index if not exists ideas_parent_idx
  on public.ideas (parent_id);

-- Tombstone untuk sinkronisasi penghapusan antar-perangkat.
create index if not exists ideas_user_deleted_idx
  on public.ideas (user_id, deleted_at);

alter table public.ideas enable row level security;

create policy "Users can view their own ideas"
  on public.ideas for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert their own ideas"
  on public.ideas for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own ideas"
  on public.ideas for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own ideas"
  on public.ideas for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- Pastikan induk ide selalu milik pengguna yang sama dan tidak membentuk siklus.
create or replace function public.enforce_idea_parent_owner()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_parent_user uuid;
  v_cursor uuid;
  v_depth integer := 0;
begin
  if new.parent_id is null then
    return new;
  end if;

  if new.parent_id = new.id then
    raise exception 'Ide tidak boleh menjadi induk dirinya sendiri';
  end if;

  select user_id into v_parent_user
  from public.ideas
  where id = new.parent_id;

  if v_parent_user is null then
    raise exception 'Induk ide tidak ditemukan';
  end if;

  if v_parent_user <> new.user_id then
    raise exception 'Induk ide milik pengguna lain';
  end if;

  v_cursor := new.parent_id;
  while v_cursor is not null loop
    v_depth := v_depth + 1;
    if v_depth > 1000 then
      raise exception 'Rantai induk ide terlalu dalam';
    end if;
    if v_cursor = new.id then
      raise exception 'Siklus induk ide terdeteksi';
    end if;
    select parent_id into v_cursor
    from public.ideas
    where id = v_cursor;
  end loop;

  return new;
end;
$$;

revoke all on function public.enforce_idea_parent_owner() from public, anon, authenticated;

drop trigger if exists ideas_parent_owner_check on public.ideas;
create trigger ideas_parent_owner_check
  before insert or update of parent_id, user_id on public.ideas
  for each row execute function public.enforce_idea_parent_owner();

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  gps_enabled boolean not null default true,
  reverse_geocode_enabled boolean not null default true,
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;

create policy "Users can view their own settings"
  on public.user_settings for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can upsert their own settings"
  on public.user_settings for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own settings"
  on public.user_settings for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

