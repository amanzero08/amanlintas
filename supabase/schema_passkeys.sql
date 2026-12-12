-- Amanlintas WebAuthn / Passkey (Sidik Jari / Face ID)
-- Jalankan di Supabase Dashboard -> SQL Editor

create table if not exists public.webauthn_credentials (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  email text null,
  public_key text not null,
  counter bigint not null default 0,
  transports text[] null,
  device_label text null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz null
);

create index if not exists webauthn_credentials_user_idx
  on public.webauthn_credentials (user_id);

-- Lookup email untuk login passkey tanpa memindai seluruh auth.users.
create index if not exists webauthn_credentials_email_idx
  on public.webauthn_credentials (email);

alter table public.webauthn_credentials enable row level security;

create policy "Users can view their own passkeys"
  on public.webauthn_credentials for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can delete their own passkeys"
  on public.webauthn_credentials for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.webauthn_challenges (
  id uuid primary key default gen_random_uuid(),
  challenge text not null,
  user_id uuid null references auth.users (id) on delete cascade,
  email text null,
  purpose text not null check (purpose in ('register', 'authenticate')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists webauthn_challenges_expires_idx
  on public.webauthn_challenges (expires_at);

alter table public.webauthn_challenges enable row level security;
-- Tidak ada policy untuk anon/authenticated; tabel ini hanya diakses oleh backend (service_role).

