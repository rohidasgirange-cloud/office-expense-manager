-- Gallery: every team member can add photos (date-wise, optional event name).
-- Everyone in the team sees all photos. Nobody can delete or change a photo once added.
insert into storage.buckets (id, name, public) values ('team-gallery', 'team-gallery', false)
  on conflict (id) do nothing;

drop policy if exists "gallery read" on storage.objects;
create policy "gallery read" on storage.objects for select to authenticated
  using (bucket_id = 'team-gallery' and exists (select 1 from public.profiles where id = auth.uid() and active));
drop policy if exists "gallery add own" on storage.objects;
create policy "gallery add own" on storage.objects for insert to authenticated
  with check (bucket_id = 'team-gallery' and (storage.foldername(name))[1] = auth.uid()::text);
-- no update / delete policy on team-gallery: files can't be replaced or removed

create table if not exists public.gallery_photos (
  id bigserial primary key,
  user_id uuid not null default auth.uid() references public.profiles(id),
  photo_path text not null,
  event_name text check (event_name is null or length(event_name) <= 120),
  taken_on date not null default ((now() at time zone 'Asia/Kolkata')::date),
  created_at timestamptz not null default now()
);
create index if not exists gallery_photos_taken on public.gallery_photos (taken_on desc, id desc);
alter table public.gallery_photos enable row level security;

drop policy if exists gallery_select on public.gallery_photos;
create policy gallery_select on public.gallery_photos for select to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and active));
drop policy if exists gallery_insert on public.gallery_photos;
create policy gallery_insert on public.gallery_photos for insert to authenticated
  with check (user_id = auth.uid() and photo_path like auth.uid()::text || '/%'
              and taken_on <= (now() at time zone 'Asia/Kolkata')::date + 1);

drop trigger if exists trg_no_delete_gallery on public.gallery_photos;
create trigger trg_no_delete_gallery before delete on public.gallery_photos for each row execute function public.prevent_delete();
create or replace function public.gallery_no_update() returns trigger language plpgsql as $$
begin raise exception 'Gallery photos cannot be changed once added.'; end $$;
drop trigger if exists trg_no_update_gallery on public.gallery_photos;
create trigger trg_no_update_gallery before update on public.gallery_photos for each row execute function public.gallery_no_update();

grant select, insert on public.gallery_photos to authenticated;
grant usage on sequence public.gallery_photos_id_seq to authenticated;

-- videos too; files are kept in original quality (no compression in the app)
alter table public.gallery_photos add column if not exists media_type text not null default 'photo' check (media_type in ('photo','video'));
alter table public.gallery_photos add column if not exists size_bytes bigint;
update storage.buckets set file_size_limit = null, allowed_mime_types = array['image/*','video/*'] where id = 'team-gallery';

-- Gallery files live in Google Drive (rohidasgirange13, via drive-photos.gs), never in Supabase Storage.
-- Supabase keeps only the record: gdrive:<id>, date, event name, who added it.
drop policy if exists "gallery read" on storage.objects;
drop policy if exists "gallery add own" on storage.objects;
update storage.buckets set file_size_limit = 1, allowed_mime_types = array['application/x-none'] where id = 'team-gallery';
drop policy if exists gallery_insert on public.gallery_photos;
create policy gallery_insert on public.gallery_photos for insert to authenticated
  with check (user_id = auth.uid() and photo_path like 'gdrive:%'
              and taken_on <= (now() at time zone 'Asia/Kolkata')::date + 1);
