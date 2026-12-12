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

