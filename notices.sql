-- =====================================================================
--  Second Opnion – NOTICE BOARD / सूचना फलक (after stationery-assets.sql)
--  Admin posts a notice; everyone gets a notification and sees it in the app;
--  each person presses "वाचलं"; Admin sees who has read it.
--  Safe to run more than once.
-- =====================================================================
create table if not exists public.notices (
  id          bigint generated always as identity primary key,
  title       text not null check (length(trim(title)) > 0),
  body        text,
  important   boolean not null default false,
  active      boolean not null default true,      -- Admin can take a notice down (it is kept, not deleted)
  created_by  uuid references public.profiles(id) default auth.uid(),
  created_at  timestamptz not null default now()
);
create table if not exists public.notice_reads (
  notice_id  bigint not null references public.notices(id),
  user_id    uuid not null references public.profiles(id) default auth.uid(),
  read_at    timestamptz not null default now(),
  primary key (notice_id, user_id)
);

create or replace function public.notice_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.created_by := auth.uid(); new.created_at := now();
  else new.created_by := old.created_by; new.created_at := old.created_at; end if;
  return new;
end $$;
drop trigger if exists trg_notice_before on public.notices;
create trigger trg_notice_before before insert or update on public.notices
  for each row execute function public.notice_before();

-- everyone (active) gets a notification for a new notice
create or replace function public.notice_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, title, body, link)
  select p.id, case when new.important then '📢 महत्त्वाची सूचना: ' else '📢 नवीन सूचना: ' end || new.title,
         left(coalesce(new.body, ''), 140), '#notices'
    from public.profiles p where p.active and p.id is distinct from new.created_by;
  return new;
end $$;
drop trigger if exists trg_notice_notify on public.notices;
create trigger trg_notice_notify after insert on public.notices
  for each row execute function public.notice_notify();

drop trigger if exists trg_audit_notices on public.notices;
create trigger trg_audit_notices after insert or update on public.notices
  for each row execute function public.log_change();
drop trigger if exists trg_no_delete_notices on public.notices;
create trigger trg_no_delete_notices before delete on public.notices
  for each row execute function public.prevent_delete();

alter table public.notices enable row level security;
alter table public.notice_reads enable row level security;
drop policy if exists notices_select on public.notices;
drop policy if exists notices_insert on public.notices;
drop policy if exists notices_update on public.notices;
create policy notices_select on public.notices for select to authenticated using (public.is_admin() or (active and public.is_active_user()));
create policy notices_insert on public.notices for insert to authenticated with check (public.is_admin());
create policy notices_update on public.notices for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists nreads_select on public.notice_reads;
drop policy if exists nreads_insert on public.notice_reads;
create policy nreads_select on public.notice_reads for select to authenticated using (public.is_admin() or user_id = auth.uid());
create policy nreads_insert on public.notice_reads for insert to authenticated with check (user_id = auth.uid() and public.is_active_user());
