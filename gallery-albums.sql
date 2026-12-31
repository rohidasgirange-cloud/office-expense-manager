-- Gallery albums (Admin only), move between albums (Admin only), delete (Admin only: hidden here, file to Drive Trash)
create table if not exists public.gallery_albums (
  id bigserial primary key,
  name text not null check (length(trim(name)) between 1 and 80),
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);
create unique index if not exists gallery_albums_name on public.gallery_albums (lower(trim(name)));
alter table public.gallery_albums enable row level security;
drop policy if exists ga_select on public.gallery_albums;
create policy ga_select on public.gallery_albums for select to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and active));
drop policy if exists ga_insert on public.gallery_albums;
create policy ga_insert on public.gallery_albums for insert to authenticated with check (public.is_admin() and created_by = auth.uid());
drop policy if exists ga_update on public.gallery_albums;
create policy ga_update on public.gallery_albums for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update on public.gallery_albums to authenticated;
grant usage on sequence public.gallery_albums_id_seq to authenticated;
drop trigger if exists trg_no_delete_gallery_albums on public.gallery_albums;
create trigger trg_no_delete_gallery_albums before delete on public.gallery_albums for each row execute function public.prevent_delete();

alter table public.gallery_photos add column if not exists album_id bigint references public.gallery_albums(id);
alter table public.gallery_photos add column if not exists deleted_at timestamptz;
alter table public.gallery_photos add column if not exists deleted_by uuid references public.profiles(id);

drop policy if exists gallery_select on public.gallery_photos;
create policy gallery_select on public.gallery_photos for select to authenticated
  using (deleted_at is null and exists (select 1 from public.profiles where id = auth.uid() and active));

create or replace function public.gallery_no_update() returns trigger language plpgsql as $$
begin
  if public.is_admin()
     and (to_jsonb(new) - 'album_id' - 'deleted_at' - 'deleted_by') = (to_jsonb(old) - 'album_id' - 'deleted_at' - 'deleted_by') then return new; end if;
  raise exception 'Gallery photos cannot be changed once added.';
end $$;

create or replace function public.gallery_move(p_ids bigint[], p_album bigint) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.is_admin() then raise exception 'Only Admin can move photos'; end if;
  if p_album is not null and not exists (select 1 from public.gallery_albums where id = p_album) then raise exception 'Album not found'; end if;
  update public.gallery_photos set album_id = p_album where id = any(p_ids);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.gallery_move(bigint[], bigint) from public, anon;
grant execute on function public.gallery_move(bigint[], bigint) to authenticated;

create or replace function public.gallery_delete(p_ids bigint[]) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.is_admin() then raise exception 'Only Admin can delete photos'; end if;
  update public.gallery_photos set deleted_at = now(), deleted_by = auth.uid() where id = any(p_ids) and deleted_at is null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.gallery_delete(bigint[]) from public, anon;
grant execute on function public.gallery_delete(bigint[]) to authenticated;
