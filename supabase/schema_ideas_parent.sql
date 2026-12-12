-- Amanlintas: Integritas pohon ide (parent_id)
-- Jalankan di Supabase Dashboard -> SQL Editor.
--
-- Masalah yang diperbaiki:
-- 1. parent_id belum tentu punya foreign key di database lama, sehingga bisa
--    menunjuk ide yang tidak ada.
-- 2. Tanpa validasi, klien bisa menautkan ide ke induk milik pengguna lain
--    (kebocoran relasi antar akun), atau membuat siklus induk.
--
-- Catatan: RLS tetap membatasi baca/tulis per user; trigger ini menambah
-- lapisan integritas relasi.

-- Bersihkan relasi yang tidak valid / lintas pengguna sebelum memasang FK.
update public.ideas as child
set parent_id = null
where child.parent_id is not null
  and not exists (
    select 1
    from public.ideas as parent
    where parent.id = child.parent_id
      and parent.user_id = child.user_id
  );

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'ideas_parent_id_fkey'
      and conrelid = 'public.ideas'::regclass
  ) then
    alter table public.ideas
      add constraint ideas_parent_id_fkey
      foreign key (parent_id) references public.ideas (id) on delete cascade;
  end if;
end
$$;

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

  -- Telusuri rantai induk untuk mencegah siklus (A -> B -> A).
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
