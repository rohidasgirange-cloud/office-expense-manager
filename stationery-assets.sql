-- =====================================================================
--  Second Opnion – STATIONERY REQUESTS + COMPANY ASSETS + LEAVE APPROVAL (after full-schema.sql)
--  Supabase → SQL Editor → paste → Run. Safe to run again.
-- =====================================================================

-- who may buy stationery for everyone (Admin ticks this on the Team page)
alter table public.profiles add column if not exists can_buy_stationery boolean not null default false;

create or replace function public.is_purchaser() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and active and (role = 'admin' or can_buy_stationery));
$$;

-- ---------------------------------------------------------------------
-- STATIONERY REQUESTS: anyone asks → purchaser buys → bill goes as an
-- expense through the normal approval / payment / accept flow
-- ---------------------------------------------------------------------
create table if not exists public.stationery_requests (
  id            bigint generated always as identity primary key,
  requested_by  uuid not null references public.profiles(id) default auth.uid(),
  req_date      date not null default (now() at time zone 'Asia/Kolkata')::date,
  items         jsonb not null,                 -- [{name, qty}]
  note          text,
  status        text not null default 'requested' check (status in ('requested','purchased','cancelled')),
  purchased_by  uuid references public.profiles(id),
  purchased_at  timestamptz,
  expense_id    bigint references public.expenses(id),
  cancel_reason text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint items_not_empty check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0)
);
create index if not exists stationery_status_idx on public.stationery_requests(status);

create or replace function public.stationery_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.requested_by := coalesce(auth.uid(), new.requested_by);
    new.status := 'requested'; new.purchased_by := null; new.purchased_at := null; new.expense_id := null;
    new.created_at := now();
  else
    new.requested_by := old.requested_by; new.items := old.items; new.created_at := old.created_at;
    if new.status = 'purchased' and old.status is distinct from 'purchased' then
      new.purchased_by := auth.uid(); new.purchased_at := now();
    end if;
    if new.status = 'cancelled' and coalesce(trim(new.cancel_reason),'') = '' then
      raise exception 'Cancel reason is required';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_stationery_before on public.stationery_requests;
create trigger trg_stationery_before before insert or update on public.stationery_requests
  for each row execute function public.stationery_before();

-- ---------------------------------------------------------------------
-- COMPANY ASSETS: employee adds what they hold (photo compulsory);
-- Admin adds what is kept at which site, and can correct anything
-- ---------------------------------------------------------------------
create table if not exists public.company_assets (
  id            bigint generated always as identity primary key,
  asset_name    text not null,
  category      text,
  serial_no     text,
  qty           integer not null default 1 check (qty > 0),
  condition     text,
  holder_type   text not null default 'employee' check (holder_type in ('employee','site')),
  holder_user   uuid references public.profiles(id),
  site_name     text,
  received_on   date,
  photo_path    text not null,
  note          text,
  status        text not null default 'active' check (status in ('active','returned','lost','damaged')),
  added_by      uuid references public.profiles(id) default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint holder_given check ((holder_type = 'employee' and holder_user is not null) or (holder_type = 'site' and coalesce(trim(site_name),'') <> ''))
);

create or replace function public.assets_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.added_by := coalesce(auth.uid(), new.added_by); new.created_at := now();
  else new.added_by := old.added_by; new.created_at := old.created_at; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_assets_before on public.company_assets;
create trigger trg_assets_before before insert or update on public.company_assets
  for each row execute function public.assets_before();

-- audit + no delete
drop trigger if exists trg_audit_stationery on public.stationery_requests;
create trigger trg_audit_stationery after insert or update on public.stationery_requests
  for each row execute function public.log_change();
drop trigger if exists trg_no_delete_stationery on public.stationery_requests;
create trigger trg_no_delete_stationery before delete on public.stationery_requests
  for each row execute function public.prevent_delete();
drop trigger if exists trg_audit_assets on public.company_assets;
create trigger trg_audit_assets after insert or update on public.company_assets
  for each row execute function public.log_change();
drop trigger if exists trg_no_delete_assets on public.company_assets;
create trigger trg_no_delete_assets before delete on public.company_assets
  for each row execute function public.prevent_delete();

-- row level security
alter table public.stationery_requests enable row level security;
alter table public.company_assets enable row level security;

drop policy if exists stationery_select on public.stationery_requests;
drop policy if exists stationery_insert on public.stationery_requests;
drop policy if exists stationery_update on public.stationery_requests;
create policy stationery_select on public.stationery_requests for select to authenticated
  using (requested_by = auth.uid() or public.is_purchaser());
create policy stationery_insert on public.stationery_requests for insert to authenticated
  with check (public.is_active_user() and requested_by = auth.uid());
create policy stationery_update on public.stationery_requests for update to authenticated
  using (public.is_purchaser()) with check (public.is_purchaser());

drop policy if exists assets_select on public.company_assets;
drop policy if exists assets_insert on public.company_assets;
drop policy if exists assets_update on public.company_assets;
create policy assets_select on public.company_assets for select to authenticated
  using (public.is_admin() or holder_user = auth.uid() or added_by = auth.uid());
create policy assets_insert on public.company_assets for insert to authenticated
  with check (public.is_admin()
              or (public.is_active_user() and holder_type = 'employee' and holder_user = auth.uid()));
create policy assets_update on public.company_assets for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- profiles: Admin can tick "can buy stationery" (existing profiles_update policy is admin-only)

-- =====================================================================
--  LEAVE APPROVAL / रजा: employee applies in advance → Admin approves →
--  those days show as leave in attendance (Sundays skipped)
-- =====================================================================
create table if not exists public.leave_requests (
  id             bigint generated always as identity primary key,
  user_id        uuid not null references public.profiles(id) default auth.uid(),
  from_date      date not null,
  to_date        date not null,
  leave_type     text not null check (leave_type in ('paid_leave','unpaid_leave','half_day')),
  reason         text not null,
  status         text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by    uuid references public.profiles(id),
  reviewed_at    timestamptz,
  reject_reason  text,
  is_late        boolean not null default false,   -- applied after the leave had started: longer process, pay may be held
  approve_note   text,                             -- Admin's note, compulsory when approving a late application
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint leave_dates check (to_date >= from_date and to_date - from_date <= 60),
  constraint leave_reject_reason check (status <> 'rejected' or coalesce(trim(reject_reason),'') <> '')
);
create index if not exists leave_user_idx on public.leave_requests(user_id, from_date);

create or replace function public.leave_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.user_id := coalesce(auth.uid(), new.user_id);
    new.status := 'pending'; new.reviewed_by := null; new.reviewed_at := null; new.reject_reason := null;
    new.is_late := new.from_date < (now() at time zone 'Asia/Kolkata')::date;
    new.created_at := now();
  else
    new.user_id := old.user_id; new.created_at := old.created_at; new.is_late := old.is_late;
    new.from_date := old.from_date; new.to_date := old.to_date; new.leave_type := old.leave_type; new.reason := old.reason;
    if new.status = 'approved' and old.status = 'pending' and new.is_late and coalesce(trim(new.approve_note),'') = '' then
      raise exception 'Late leave application: write a note before approving';
    end if;
    if old.status <> 'pending' and new.status is distinct from old.status then
      raise exception 'This leave is already %', old.status;
    end if;
    if new.status is distinct from old.status then new.reviewed_by := auth.uid(); new.reviewed_at := now(); end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_leave_before on public.leave_requests;
create trigger trg_leave_before before insert or update on public.leave_requests
  for each row execute function public.leave_before();

-- on approval, mark those days in attendance (days already checked in are left as they are)
create or replace function public.leave_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare d date;
begin
  if new.status = 'approved' and old.status is distinct from 'approved' then
    for d in select generate_series(new.from_date, new.to_date, interval '1 day')::date loop
      continue when extract(dow from d) = 0;          -- Sunday weekly off
      insert into public.attendance (user_id, att_date, status, note, marked_by)
      values (new.user_id, d, new.leave_type, 'Leave #' || new.id || ': ' || new.reason, auth.uid())
      on conflict (user_id, att_date) do update
        set status = excluded.status, note = excluded.note, marked_by = excluded.marked_by
        where attendance.check_in is null;
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists trg_leave_after on public.leave_requests;
create trigger trg_leave_after after update on public.leave_requests
  for each row execute function public.leave_after();

drop trigger if exists trg_audit_leave on public.leave_requests;
create trigger trg_audit_leave after insert or update on public.leave_requests
  for each row execute function public.log_change();
drop trigger if exists trg_no_delete_leave on public.leave_requests;
create trigger trg_no_delete_leave before delete on public.leave_requests
  for each row execute function public.prevent_delete();

alter table public.leave_requests enable row level security;
drop policy if exists leave_select on public.leave_requests;
drop policy if exists leave_insert on public.leave_requests;
drop policy if exists leave_update on public.leave_requests;
create policy leave_select on public.leave_requests for select to authenticated
  using (public.is_admin() or user_id = auth.uid());
create policy leave_insert on public.leave_requests for insert to authenticated
  with check (public.is_active_user() and user_id = auth.uid());
create policy leave_update on public.leave_requests for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
