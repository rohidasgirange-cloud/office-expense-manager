-- =====================================================================
--  Second Opnion – Office Expense & Attendance : FULL SCHEMA (fresh project)
--  = schema.sql (expenses, income, team, audit, bills storage)
--  + attendance.sql (attendance, movements, expense items, payments)
--  + stationery-assets.sql (stationery requests, company assets, leave approval, handover report, notifications)
--  + salary.sql (salary settings, monthly salary, salary slips)
--  + notices.sql (notice board)
--  + employee-profile.sql (employee details, private documents)
--  + team-today.sql (today's team attendance for everyone, "why I came here" on arrival)
--  Run once on an EMPTY Supabase project: SQL Editor → paste → Run.
-- =====================================================================

-- =====================================================================
--  Second Opinion – Office Expense Manager
--  Supabase schema  (Supabase → SQL Editor → New query → paste → Run)
--  Safe to run once on a fresh project.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. PROFILES  (one row per login user)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id),
  full_name   text not null default '',
  email       text,
  role        text not null default 'member' check (role in ('admin','member')),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- helper: is the current user an active admin?
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role = 'admin' and active);
$$;

-- helper: is the current user active?
create or replace function public.is_active_user() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active);
$$;

-- auto-create a profile when a user is added in Authentication → Users
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (new.id,
          coalesce(nullif(new.raw_user_meta_data->>'full_name',''), split_part(new.email,'@',1)),
          new.email,
          -- these two logins become Admin automatically when added in Authentication → Users
          case when lower(new.email) in ('rohidasgirange13@gmail.com','secondopnion@gmail.com') then 'admin' else 'member' end)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 2. INCOMES  (money received after agreement — Admin only)
-- ---------------------------------------------------------------------
create table if not exists public.incomes (
  id               bigint generated always as identity primary key,
  entry_date       date not null default current_date,
  client_name      text not null,
  project          text,
  flat_no          text,
  deal_type        text not null check (deal_type in ('agreement_to_sale','supplementary_deed','other')),
  total_amount     numeric(12,2) not null check (total_amount > 0),
  office_share     numeric(12,2) not null check (office_share >= 0),
  builder_share    numeric(12,2) generated always as (total_amount - office_share) stored,
  builder_paid     boolean not null default false,
  builder_paid_on  date,
  builder_paid_ref text,
  notes            text,
  is_cancelled     boolean not null default false,
  cancel_reason    text,
  created_by       uuid references public.profiles(id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint office_not_more_than_total check (office_share <= total_amount)
);

-- Office share rules.  To change the rates later, edit the two numbers below
-- (and the same numbers in js/config.js) and run this function again.
create or replace function public.income_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT'
     or new.deal_type    is distinct from old.deal_type
     or new.total_amount is distinct from old.total_amount then
    if new.deal_type = 'agreement_to_sale' then
      new.office_share := 11400;
    elsif new.deal_type = 'supplementary_deed' then
      new.office_share := 10300;
    end if;
  end if;

  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now();
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;

  if new.builder_paid then
    new.builder_paid_on := coalesce(new.builder_paid_on, current_date);
  else
    new.builder_paid_on := null;
    new.builder_paid_ref := null;
  end if;

  if new.is_cancelled and coalesce(trim(new.cancel_reason),'') = '' then
    raise exception 'Cancel reason is required';
  end if;

  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_income_before on public.incomes;
create trigger trg_income_before
  before insert or update on public.incomes
  for each row execute function public.income_before();

-- ---------------------------------------------------------------------
-- 3. EXPENSES  (entered by any team member, approved by Admin)
-- ---------------------------------------------------------------------
create table if not exists public.expenses (
  id             bigint generated always as identity primary key,
  expense_date   date not null,
  category       text not null,
  description    text not null,
  amount         numeric(12,2) not null check (amount > 0),
  bill_path      text,
  bill_name      text,
  status         text not null default 'pending' check (status in ('pending','approved','rejected')),
  reject_reason  text,
  submitted_by   uuid references public.profiles(id),
  reviewed_by    uuid references public.profiles(id),
  reviewed_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint reject_needs_reason check (status <> 'rejected' or coalesce(trim(reject_reason),'') <> '')
);

create or replace function public.expense_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.submitted_by  := coalesce(auth.uid(), new.submitted_by);
    new.status        := 'pending';
    new.reject_reason := null;
    new.reviewed_by   := null;
    new.reviewed_at   := null;
    new.created_at    := now();
  else
    new.submitted_by := old.submitted_by;
    new.created_at   := old.created_at;
    if new.status is distinct from old.status then
      new.reviewed_by := auth.uid();
      new.reviewed_at := now();
      if new.status = 'approved' then new.reject_reason := null; end if;
      if new.status = 'pending'  then
        new.reject_reason := null; new.reviewed_by := null; new.reviewed_at := null;
      end if;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_expense_before on public.expenses;
create trigger trg_expense_before
  before insert or update on public.expenses
  for each row execute function public.expense_before();

create index if not exists expenses_status_idx on public.expenses(status);
create index if not exists expenses_user_idx   on public.expenses(submitted_by);
create index if not exists expenses_date_idx   on public.expenses(expense_date);
create index if not exists incomes_date_idx    on public.incomes(entry_date);

-- ---------------------------------------------------------------------
-- 4. AUDIT LOG  (every insert / update is recorded, forever)
-- ---------------------------------------------------------------------
create table if not exists public.audit_log (
  id          bigint generated always as identity primary key,
  table_name  text not null,
  record_id   text,
  action      text not null,
  changed_by  uuid,
  changed_at  timestamptz not null default now(),
  old_data    jsonb,
  new_data    jsonb
);

create or replace function public.log_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_log (table_name, record_id, action, changed_by, old_data, new_data)
  values (tg_table_name,
          coalesce((to_jsonb(new)->>'id'), (to_jsonb(old)->>'id')),
          tg_op,
          auth.uid(),
          case when tg_op = 'INSERT' then null else to_jsonb(old) end,
          case when tg_op = 'DELETE' then null else to_jsonb(new) end);
  return coalesce(new, old);
end $$;

drop trigger if exists trg_audit_incomes  on public.incomes;
drop trigger if exists trg_audit_expenses on public.expenses;
drop trigger if exists trg_audit_profiles on public.profiles;
create trigger trg_audit_incomes  after insert or update on public.incomes  for each row execute function public.log_change();
create trigger trg_audit_expenses after insert or update on public.expenses for each row execute function public.log_change();
create trigger trg_audit_profiles after insert or update on public.profiles for each row execute function public.log_change();

-- ---------------------------------------------------------------------
-- 5. NO PERMANENT DELETE  (blocks delete even from the dashboard / API)
-- ---------------------------------------------------------------------
create or replace function public.prevent_delete() returns trigger
language plpgsql as $$
begin
  raise exception 'Records in % cannot be deleted. Use Cancel / Reject instead.', tg_table_name;
end $$;

create or replace function public.prevent_update() returns trigger
language plpgsql as $$
begin
  raise exception 'Audit log is read-only.';
end $$;

drop trigger if exists trg_no_delete_incomes  on public.incomes;
drop trigger if exists trg_no_delete_expenses on public.expenses;
drop trigger if exists trg_no_delete_profiles on public.profiles;
drop trigger if exists trg_no_delete_audit    on public.audit_log;
drop trigger if exists trg_no_update_audit    on public.audit_log;
create trigger trg_no_delete_incomes  before delete on public.incomes   for each row execute function public.prevent_delete();
create trigger trg_no_delete_expenses before delete on public.expenses  for each row execute function public.prevent_delete();
create trigger trg_no_delete_profiles before delete on public.profiles  for each row execute function public.prevent_delete();
create trigger trg_no_delete_audit    before delete on public.audit_log for each row execute function public.prevent_delete();
create trigger trg_no_update_audit    before update on public.audit_log for each row execute function public.prevent_update();

-- ---------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
alter table public.profiles  enable row level security;
alter table public.incomes   enable row level security;
alter table public.expenses  enable row level security;
alter table public.audit_log enable row level security;

-- profiles: everyone logged in can see names; only admin edits
drop policy if exists profiles_select on public.profiles;
drop policy if exists profiles_update on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using (true);
create policy profiles_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- incomes: admin only
drop policy if exists incomes_select on public.incomes;
drop policy if exists incomes_insert on public.incomes;
drop policy if exists incomes_update on public.incomes;
create policy incomes_select on public.incomes for select to authenticated using (public.is_admin());
create policy incomes_insert on public.incomes for insert to authenticated with check (public.is_admin());
create policy incomes_update on public.incomes for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- expenses: member sees & adds own; admin sees all and approves
drop policy if exists expenses_select on public.expenses;
drop policy if exists expenses_insert on public.expenses;
drop policy if exists expenses_update on public.expenses;
create policy expenses_select on public.expenses for select to authenticated
  using (public.is_admin() or submitted_by = auth.uid());
create policy expenses_insert on public.expenses for insert to authenticated
  with check (public.is_active_user() and submitted_by = auth.uid());
create policy expenses_update on public.expenses for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- audit log: admin can read
drop policy if exists audit_select on public.audit_log;
create policy audit_select on public.audit_log for select to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------
-- 7. BILL STORAGE  (private bucket "bills", max 10 MB, image / PDF)
--    Files go in  bills/<user-id>/<file>.  No update / delete policy,
--    so an uploaded bill can never be replaced or removed from the app.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bills', 'bills', false, 10485760,
        array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;

drop policy if exists "bills_insert_own_folder" on storage.objects;
drop policy if exists "bills_read_own_or_admin" on storage.objects;
create policy "bills_insert_own_folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'bills' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "bills_read_own_or_admin" on storage.objects for select to authenticated
  using (bucket_id = 'bills'
         and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- =====================================================================
--  AFTER creating your own login in Authentication → Users, make yourself
--  Admin by running (change the email):
--
--    update public.profiles set role = 'admin', full_name = 'Your Name'
--    where email = 'you@example.com';
-- =====================================================================


-- =====================================================================
--  Second Opnion – ATTENDANCE / हजेरी + expense add-ons (after schema.sql)
--  Supabase → SQL Editor → New query → paste this whole file → Run.
--  Run it ONCE, after schema.sql. Safe to run again.
-- =====================================================================

create table if not exists public.attendance (
  id              bigint generated always as identity primary key,
  user_id         uuid not null references public.profiles(id),
  att_date        date not null,
  check_in        timestamptz,
  check_out       timestamptz,
  in_lat          double precision,
  in_lng          double precision,
  out_lat         double precision,
  out_lng         double precision,
  work_mode       text not null default 'office' check (work_mode in ('office','reg_office','outside')),
  place_name      text,          -- registration office (Haveli no.) or outside site
  purpose         text,
  assigned_by     text,          -- who gave the work
  att_photo_path  text,          -- live photo at check in (name, time, location printed on it)
  photo_taken_at  timestamptz,
  out_photo_path  text,          -- live photo at check out
  out_photo_at    timestamptz,
  status          text not null default 'present'
                  check (status in ('present','half_day','paid_leave','unpaid_leave','absent','holiday')),
  note            text,
  marked_by       uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (user_id, att_date)
);
create index if not exists attendance_date_idx on public.attendance(att_date);

-- moving to another place during the day: "left" and "reached", each with a photo
create table if not exists public.attendance_moves (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references public.profiles(id),
  att_date      date not null,
  kind          text not null check (kind in ('leave','reach')),
  at            timestamptz not null default now(),
  place_mode    text check (place_mode in ('office','reg_office','outside')),
  place_name    text,
  purpose       text,
  assigned_by   text,
  lat           double precision not null,
  lng           double precision not null,
  photo_path    text not null,
  photo_at      timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists attendance_moves_idx on public.attendance_moves(user_id, att_date);

create or replace function public.attendance_before() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if new.check_out is not null and new.check_in is not null and new.check_out < new.check_in then
    raise exception 'Check-out time cannot be before check-in time';
  end if;
  return new;
end $$;
drop trigger if exists trg_attendance_before on public.attendance;
create trigger trg_attendance_before before insert or update on public.attendance
  for each row execute function public.attendance_before();

-- Times come from the SERVER clock (India time), so nobody can change the
-- phone's time to fake it. A live photo and location are compulsory.
create or replace function public.att_check_photo(p_lat double precision, p_lng double precision, p_photo text)
returns void language plpgsql as $$
begin
  if p_lat is null or p_lng is null then raise exception 'Location is required'; end if;
  if coalesce(p_photo,'') = '' or (p_photo not like 'gdrive:%' and split_part(p_photo, '/', 1) <> auth.uid()::text) then
    raise exception 'Live photo is required';
  end if;
end $$;

drop function if exists public.att_check_in(double precision, double precision);
drop function if exists public.att_check_in(double precision, double precision, text);
drop function if exists public.att_check_in(double precision, double precision, text, text, timestamptz);
create or replace function public.att_check_in(p_lat double precision, p_lng double precision, p_mode text,
    p_place text, p_purpose text, p_assigned text, p_photo text, p_photo_at timestamptz)
returns public.attendance
language plpgsql security definer set search_path = public as $$
declare
  d date := (now() at time zone 'Asia/Kolkata')::date;
  r public.attendance;
begin
  if not public.is_active_user() then raise exception 'Your account is inactive'; end if;
  if p_mode not in ('office','reg_office','outside') then raise exception 'Choose Office, Registration office or Outside'; end if;
  perform public.att_check_photo(p_lat, p_lng, p_photo);
  if p_mode <> 'office' and (coalesce(trim(p_place),'') = '' or coalesce(trim(p_purpose),'') = '' or coalesce(trim(p_assigned),'') = '') then
    raise exception 'Place, purpose and who gave the work are required';
  end if;
  insert into public.attendance (user_id, att_date, check_in, in_lat, in_lng, work_mode, place_name, purpose, assigned_by,
                                 att_photo_path, photo_taken_at, status, marked_by)
  values (auth.uid(), d, now(), p_lat, p_lng, p_mode, p_place, p_purpose, p_assigned, p_photo, p_photo_at, 'present', auth.uid())
  on conflict (user_id, att_date) do update
    set check_in = now(), in_lat = excluded.in_lat, in_lng = excluded.in_lng, work_mode = excluded.work_mode,
        place_name = excluded.place_name, purpose = excluded.purpose, assigned_by = excluded.assigned_by,
        att_photo_path = excluded.att_photo_path, photo_taken_at = excluded.photo_taken_at, status = 'present'
    where attendance.check_in is null
  returning * into r;
  if r.id is null then raise exception 'You have already checked in today'; end if;
  return r;
end $$;

drop function if exists public.att_check_out(double precision, double precision);
create or replace function public.att_check_out(p_lat double precision, p_lng double precision, p_photo text, p_photo_at timestamptz)
returns public.attendance
language plpgsql security definer set search_path = public as $$
declare
  d date := (now() at time zone 'Asia/Kolkata')::date;
  r public.attendance;
begin
  if not public.is_active_user() then raise exception 'Your account is inactive'; end if;
  perform public.att_check_photo(p_lat, p_lng, p_photo);
  update public.attendance
     set check_out = now(), out_lat = p_lat, out_lng = p_lng, out_photo_path = p_photo, out_photo_at = p_photo_at
   where user_id = auth.uid() and att_date = d and check_in is not null and check_out is null
  returning * into r;
  if r.id is null then raise exception 'Please check in first (or you have already checked out today)'; end if;
  return r;
end $$;

create or replace function public.att_move(p_kind text, p_mode text, p_place text, p_purpose text, p_assigned text,
    p_lat double precision, p_lng double precision, p_photo text, p_photo_at timestamptz)
returns public.attendance_moves
language plpgsql security definer set search_path = public as $$
declare
  d date := (now() at time zone 'Asia/Kolkata')::date;
  last_kind text;
  last_m public.attendance_moves;
  m public.attendance_moves;
begin
  if not public.is_active_user() then raise exception 'Your account is inactive'; end if;
  perform public.att_check_photo(p_lat, p_lng, p_photo);
  if not exists (select 1 from public.attendance where user_id = auth.uid() and att_date = d and check_in is not null and check_out is null) then
    raise exception 'Please check in first';
  end if;
  select * into last_m from public.attendance_moves where user_id = auth.uid() and att_date = d order by at desc, id desc limit 1;
  last_kind := last_m.kind;
  if p_kind = 'leave' then
    if last_kind = 'leave' then raise exception 'Mark "Reached" for the last place first'; end if;
    if p_mode not in ('office','reg_office','outside') then raise exception 'Choose where you are going'; end if;
    if coalesce(trim(p_purpose),'') = '' or coalesce(trim(p_assigned),'') = '' then raise exception 'Purpose and who gave the work are required'; end if;
    insert into public.attendance_moves (user_id, att_date, kind, place_mode, place_name, purpose, assigned_by, lat, lng, photo_path, photo_at)
    values (auth.uid(), d, 'leave', p_mode, p_place, p_purpose, p_assigned, p_lat, p_lng, p_photo, p_photo_at) returning * into m;
  elsif p_kind = 'reach' then
    if coalesce(last_kind,'') <> 'leave' then raise exception 'Nothing to mark as reached'; end if;
    insert into public.attendance_moves (user_id, att_date, kind, place_mode, place_name, purpose, assigned_by, lat, lng, photo_path, photo_at)
    values (auth.uid(), d, 'reach', last_m.place_mode, last_m.place_name, last_m.purpose, last_m.assigned_by, p_lat, p_lng, p_photo, p_photo_at) returning * into m;
  else
    raise exception 'Unknown entry';
  end if;
  return m;
end $$;

revoke all on function public.att_check_in(double precision, double precision, text, text, text, text, text, timestamptz) from public, anon;
revoke all on function public.att_check_out(double precision, double precision, text, timestamptz) from public, anon;
revoke all on function public.att_move(text, text, text, text, text, double precision, double precision, text, timestamptz) from public, anon;
grant execute on function public.att_check_in(double precision, double precision, text, text, text, text, text, timestamptz) to authenticated;
grant execute on function public.att_check_out(double precision, double precision, text, timestamptz) to authenticated;
grant execute on function public.att_move(text, text, text, text, text, double precision, double precision, text, timestamptz) to authenticated;

-- audit + no delete (same rules as expenses)
drop trigger if exists trg_audit_attendance on public.attendance;
create trigger trg_audit_attendance after insert or update on public.attendance
  for each row execute function public.log_change();
drop trigger if exists trg_no_delete_attendance on public.attendance;
create trigger trg_no_delete_attendance before delete on public.attendance
  for each row execute function public.prevent_delete();
drop trigger if exists trg_audit_moves on public.attendance_moves;
create trigger trg_audit_moves after insert or update on public.attendance_moves
  for each row execute function public.log_change();
drop trigger if exists trg_no_delete_moves on public.attendance_moves;
create trigger trg_no_delete_moves before delete on public.attendance_moves
  for each row execute function public.prevent_delete();

-- security: member sees own rows and writes only through the functions above;
-- admin sees everyone and can correct / mark leave.
alter table public.attendance enable row level security;
alter table public.attendance_moves enable row level security;
drop policy if exists attendance_select on public.attendance;
drop policy if exists attendance_insert on public.attendance;
drop policy if exists attendance_update on public.attendance;
create policy attendance_select on public.attendance for select to authenticated
  using (public.is_admin() or user_id = auth.uid());
create policy attendance_insert on public.attendance for insert to authenticated
  with check (public.is_admin());
create policy attendance_update on public.attendance for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists moves_select on public.attendance_moves;
create policy moves_select on public.attendance_moves for select to authenticated
  using (public.is_admin() or user_id = auth.uid());

-- =====================================================================
--  EXPENSE ITEMS + PRODUCT PHOTO  (product purchase vs service charges)
-- =====================================================================
alter table public.expenses add column if not exists expense_type text
  check (expense_type in ('product','service'));
alter table public.expenses add column if not exists items jsonb;
alter table public.expenses add column if not exists photo_path text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'product_needs_photo') then
    alter table public.expenses add constraint product_needs_photo
      check (expense_type is distinct from 'product' or photo_path is not null);
  end if;
end $$;

-- =====================================================================
--  PAYMENT OF APPROVED EXPENSES  (admin pays → employee accepts)
-- =====================================================================
alter table public.expenses add column if not exists pay_status text check (pay_status in ('paid','received'));
alter table public.expenses add column if not exists pay_method text check (pay_method in ('cash','online'));
alter table public.expenses add column if not exists paid_on date;
alter table public.expenses add column if not exists paid_by uuid references public.profiles(id);
alter table public.expenses add column if not exists pay_ref text;
alter table public.expenses add column if not exists cash_handed_to text;
alter table public.expenses add column if not exists pay_note text;
alter table public.expenses add column if not exists pay_proof_path text;
alter table public.expenses add column if not exists received_at timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'pay_only_when_approved') then
    alter table public.expenses add constraint pay_only_when_approved
      check (pay_status is null or status = 'approved');
  end if;
end $$;

-- employee confirms "पैसे मिळाले" for their own paid expense
create or replace function public.expense_confirm_received(p_id bigint)
returns public.expenses
language plpgsql security definer set search_path = public as $$
declare r public.expenses;
begin
  if not public.is_active_user() then raise exception 'Your account is inactive'; end if;
  update public.expenses set pay_status = 'received', received_at = now()
   where id = p_id and submitted_by = auth.uid() and pay_status = 'paid'
  returning * into r;
  if r.id is null then raise exception 'This payment is not waiting for your confirmation'; end if;
  return r;
end $$;
revoke all on function public.expense_confirm_received(bigint) from public, anon;
grant execute on function public.expense_confirm_received(bigint) to authenticated;

-- admin can upload the payment screenshot into the employee's own folder,
-- so the employee can see it too
drop policy if exists "bills_insert_admin_any" on storage.objects;
create policy "bills_insert_admin_any" on storage.objects for insert to authenticated
  with check (bucket_id = 'bills' and public.is_admin());

-- =====================================================================
--  Second Opnion – STATIONERY + COMPANY ASSETS + LEAVE APPROVAL + HANDOVER REPORT + NOTIFICATIONS (after full-schema.sql)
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
  alternate_user uuid references public.profiles(id),   -- colleague who will look after the work
  pending_work   text,                                  -- list of pending work handed over
  handover_status text not null default 'waiting' check (handover_status in ('waiting','accepted','declined')),
  handover_at    timestamptz,
  handover_note  text,
  is_late        boolean not null default false,   -- applied after the leave had started: longer process, pay may be held
  approve_note   text,                             -- Admin's note, compulsory when approving a late application
  report_items   jsonb,                            -- after the leave: covering person's status of each handed-over task
  report_at      timestamptz,                      -- when that handover report was submitted
  report_reminded_at timestamptz,
  report_confirmed_at timestamptz,                 -- the leave-taker read the status report and confirmed it
  report_back_note text,                           -- leave-taker sent the report back to the covering person
  final_approved_at timestamptz,                   -- Admin's final approval: only then the leave counts as leave (no pay effect)
  final_approved_by uuid references public.profiles(id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint leave_dates check (to_date >= from_date and to_date - from_date <= 60),
  constraint leave_reject_reason check (status <> 'rejected' or coalesce(trim(reject_reason),'') <> '')
);
alter table public.leave_requests add column if not exists report_items jsonb;
alter table public.leave_requests add column if not exists report_at timestamptz;
alter table public.leave_requests add column if not exists report_reminded_at timestamptz;
alter table public.leave_requests add column if not exists report_confirmed_at timestamptz;
alter table public.leave_requests add column if not exists report_back_note text;
alter table public.leave_requests add column if not exists final_approved_at timestamptz;
alter table public.leave_requests add column if not exists final_approved_by uuid references public.profiles(id);
-- approved leave stays "report pending" in attendance until the covering person submits the handover report
alter table public.attendance drop constraint if exists attendance_status_check;
alter table public.attendance add constraint attendance_status_check
  check (status in ('present','half_day','paid_leave','unpaid_leave','absent','holiday','leave_pending'));
create index if not exists leave_user_idx on public.leave_requests(user_id, from_date);

create or replace function public.leave_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.user_id := coalesce(auth.uid(), new.user_id);
    new.status := 'pending'; new.reviewed_by := null; new.reviewed_at := null; new.reject_reason := null;
    new.handover_status := 'waiting'; new.handover_at := null; new.handover_note := null;
    if new.alternate_user is null or new.alternate_user = new.user_id then raise exception 'Choose the colleague who will look after your work'; end if;
    if coalesce(trim(new.pending_work),'') = '' then raise exception 'Write the list of pending work'; end if;
    new.is_late := new.from_date < (now() at time zone 'Asia/Kolkata')::date;
    new.created_at := now();
  else
    new.user_id := old.user_id; new.created_at := old.created_at; new.is_late := old.is_late;
    new.from_date := old.from_date; new.to_date := old.to_date; new.leave_type := old.leave_type; new.reason := old.reason;
    new.pending_work := old.pending_work; new.alternate_user := old.alternate_user;
    if current_setting('so.handover', true) is distinct from 'on' then
      new.handover_status := old.handover_status; new.handover_at := old.handover_at; new.handover_note := old.handover_note;
      new.report_items := old.report_items; new.report_at := old.report_at; new.report_reminded_at := old.report_reminded_at;
      new.report_confirmed_at := old.report_confirmed_at; new.report_back_note := old.report_back_note;
    end if;
    -- Admin's final approval: only after the leave-taker confirmed the covering person's report
    if new.final_approved_at is distinct from old.final_approved_at then
      if old.final_approved_at is not null then raise exception 'Final approval is already given'; end if;
      if old.status <> 'approved' or old.report_confirmed_at is null then
        raise exception 'Final approval only after the handover report is submitted and confirmed';
      end if;
      new.final_approved_at := now(); new.final_approved_by := auth.uid();
    else
      new.final_approved_by := old.final_approved_by;
    end if;
    if new.status = 'approved' and old.status = 'pending' and new.handover_status <> 'accepted' then
      raise exception 'The alternate has not accepted the handover yet';
    end if;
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
-- the alternate reads the pending work and accepts (then it goes to Admin) or declines
create or replace function public.leave_handover(p_id bigint, p_accept boolean, p_note text default null)
returns public.leave_requests
language plpgsql security definer set search_path = public as $$
declare r public.leave_requests;
begin
  if not public.is_active_user() then raise exception 'Your account is inactive'; end if;
  if not p_accept and coalesce(trim(p_note),'') = '' then raise exception 'Write why you cannot take this work'; end if;
  perform set_config('so.handover', 'on', true);
  update public.leave_requests
     set handover_status = case when p_accept then 'accepted' else 'declined' end,
         handover_at = now(), handover_note = nullif(trim(p_note),''),
         status = case when p_accept then status else 'rejected' end,
         reject_reason = case when p_accept then reject_reason
           else 'पर्यायी व्यक्तीने काम स्वीकारलं नाही (' || trim(p_note) || '), त्यामुळे तुमची रजा होणार नाही. दुसऱ्या सहकाऱ्यासह नवीन अर्ज करा.' end
   where id = p_id and alternate_user = auth.uid() and status = 'pending' and handover_status = 'waiting'
  returning * into r;
  perform set_config('so.handover', 'off', true);
  if r.id is null then raise exception 'This handover is not waiting for you'; end if;
  return r;
end $$;
-- if the colleague never accepts: on the leave's first day (or 24 hours after a late
-- application) the request is closed as not granted. The app calls this on every load.
create or replace function public.leave_expire() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer; r public.leave_requests;
begin
  perform set_config('so.handover', 'on', true);
  update public.leave_requests
     set status = 'rejected',
         reject_reason = 'पर्यायी व्यक्तीने वेळेत काम स्वीकारलं नाही, त्यामुळे तुमची रजा होणार नाही. दुसऱ्या सहकाऱ्यासह नवीन अर्ज करा.'
   where status = 'pending' and handover_status = 'waiting'
     and ((not is_late and from_date <= (now() at time zone 'Asia/Kolkata')::date)
          or (is_late and created_at < now() - interval '24 hours'));
  get diagnostics n = row_count;
  -- leave is over and the covering person has not submitted the handover report yet: remind once
  for r in select * from public.leave_requests
            where status = 'approved' and report_at is null and report_reminded_at is null
              and from_date < (now() at time zone 'Asia/Kolkata')::date loop
    perform public.notify(r.alternate_user, 'हँडओव्हर रिपोर्ट बाकी',
      coalesce((select full_name from public.profiles where id = r.user_id), 'सहकारी') || ' च्या रजेच्या कामांचा status (डन / पेंडिंग) अजून टाकलेला नाही. रिपोर्ट सबमिट करा.', '#attendance');
    update public.leave_requests set report_reminded_at = now() where id = r.id;
  end loop;
  perform set_config('so.handover', 'off', true);
  return n;
end $$;

-- after the leave, the covering person marks each handed-over task done / not done (remark needed when not done).
-- Until this is submitted, those leave days show as "leave, report pending" in attendance.
create or replace function public.leave_report(p_id bigint, p_items jsonb)
returns public.leave_requests
language plpgsql security definer set search_path = public as $$
declare r public.leave_requests; it jsonb;
begin
  if not public.is_active_user() then raise exception 'Your account is inactive'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Mark the status of each task'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce(trim(it->>'task'),'') = '' or jsonb_typeof(it->'done') <> 'boolean' then raise exception 'Mark done / not done for each task'; end if;
    if not (it->>'done')::boolean and coalesce(trim(it->>'remark'),'') = '' then
      raise exception 'Write a remark for each pending task'; end if;
  end loop;
  perform set_config('so.handover', 'on', true);
  update public.leave_requests set report_items = p_items, report_at = now(), report_back_note = null
   where id = p_id and alternate_user = auth.uid() and status = 'approved' and report_at is null
     and from_date <= (now() at time zone 'Asia/Kolkata')::date
  returning * into r;
  perform set_config('so.handover', 'off', true);
  if r.id is null then raise exception 'This handover report is not due from you'; end if;
  return r;
end $$;
-- the leave-taker reads the status of each task and confirms it (then it goes to Admin for final approval),
-- or sends it back to the covering person with a note
create or replace function public.leave_report_confirm(p_id bigint, p_ok boolean, p_note text default null)
returns public.leave_requests
language plpgsql security definer set search_path = public as $$
declare r public.leave_requests;
begin
  if not public.is_active_user() then raise exception 'Your account is inactive'; end if;
  if not p_ok and coalesce(trim(p_note),'') = '' then raise exception 'Write what needs to be corrected'; end if;
  perform set_config('so.handover', 'on', true);
  update public.leave_requests
     set report_confirmed_at = case when p_ok then now() else null end,
         report_at = case when p_ok then report_at else null end,
         report_back_note = case when p_ok then null else trim(p_note) end
   where id = p_id and user_id = auth.uid() and status = 'approved' and report_at is not null and report_confirmed_at is null
  returning * into r;
  perform set_config('so.handover', 'off', true);
  if r.id is null then raise exception 'This report is not waiting for your confirmation'; end if;
  return r;
end $$;
revoke all on function public.leave_report_confirm(bigint, boolean, text) from public, anon;
grant execute on function public.leave_report_confirm(bigint, boolean, text) to authenticated;

revoke all on function public.leave_report(bigint, jsonb) from public, anon;
grant execute on function public.leave_report(bigint, jsonb) to authenticated;
revoke all on function public.leave_expire() from public, anon;
grant execute on function public.leave_expire() to authenticated;


-- team calendar: everyone sees who is on approved leave and who covers (no reason, no work list)
create or replace function public.team_leaves(p_from date, p_to date)
returns table (user_id uuid, from_date date, to_date date, alternate_user uuid)
language sql stable security definer set search_path = public as $$
  select l.user_id, l.from_date, l.to_date, l.alternate_user from public.leave_requests l
   where public.is_active_user() and l.status = 'approved' and l.from_date <= p_to and l.to_date >= p_from
$$;
revoke all on function public.team_leaves(date, date) from public, anon;
grant execute on function public.team_leaves(date, date) to authenticated;
revoke all on function public.leave_handover(bigint, boolean, text) from public, anon;
grant execute on function public.leave_handover(bigint, boolean, text) to authenticated;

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
      continue when extract(dow from d) = public.weekly_off_of(new.user_id);   -- that person's weekly off
      insert into public.attendance (user_id, att_date, status, note, marked_by)
      values (new.user_id, d, 'leave_pending', 'Leave #' || new.id || ': ' || new.reason || ' (प्रक्रिया पूर्ण होणं बाकी)', auth.uid())
      on conflict (user_id, att_date) do update
        set status = excluded.status, note = excluded.note, marked_by = excluded.marked_by
        where attendance.check_in is null;
    end loop;
  end if;
  -- Admin's final approval: the leave days now count as the approved leave type (no pay effect)
  if new.final_approved_at is not null and old.final_approved_at is null then
    update public.attendance set status = new.leave_type, note = 'Leave #' || new.id || ': ' || new.reason
     where user_id = new.user_id and att_date between new.from_date and new.to_date and status = 'leave_pending';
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
  using (public.is_admin() or user_id = auth.uid() or alternate_user = auth.uid());
create policy leave_insert on public.leave_requests for insert to authenticated
  with check (public.is_active_user() and user_id = auth.uid());
create policy leave_update on public.leave_requests for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- =====================================================================
--  IN-APP NOTIFICATIONS (bell): each person sees only their own
-- =====================================================================
create table if not exists public.notifications (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles(id),
  title       text not null,
  body        text,
  link        text,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications(user_id, created_at desc);
alter table public.notifications enable row level security;
drop policy if exists notif_select on public.notifications;
drop policy if exists notif_update on public.notifications;
create policy notif_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notif_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
-- no insert/delete policy: rows are only made by the triggers below

create or replace function public.notify(p_user uuid, p_title text, p_body text, p_link text)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, title, body, link) select p_user, p_title, p_body, p_link where p_user is not null;
$$;
create or replace function public.notify_admins(p_title text, p_body text, p_link text)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, title, body, link)
  select id, p_title, p_body, p_link from public.profiles where role = 'admin' and active;
$$;
revoke all on function public.notify(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.notify_admins(text, text, text) from public, anon, authenticated;

-- =====================================================================
--  WEEKLY OFF / साप्ताहिक सुट्टी: each person asks for a day, Admin approves.
--  0 = Sunday … 6 = Saturday. Until approved, Sunday is used.
-- =====================================================================
alter table public.profiles add column if not exists weekly_off smallint check (weekly_off between 0 and 6);
alter table public.profiles add column if not exists weekly_off_requested smallint check (weekly_off_requested between 0 and 6);
alter table public.profiles add column if not exists weekly_off_req_at timestamptz;

create or replace function public.weekly_off_of(p_user uuid) returns smallint
language sql stable security definer set search_path = public as $$
  select coalesce((select weekly_off from public.profiles where id = p_user), 0)::smallint
$$;

create or replace function public.request_weekly_off(p_day int) returns void
language plpgsql security definer set search_path = public as $$
declare who text;
begin
  if not public.is_active_user() then raise exception 'Your account is inactive'; end if;
  if p_day is null or p_day < 0 or p_day > 6 then raise exception 'Choose a day'; end if;
  update public.profiles set weekly_off_requested = p_day, weekly_off_req_at = now() where id = auth.uid()
  returning coalesce(full_name, email) into who;
  perform public.notify_admins('Weekly off मंजुरीसाठी: ' || who,
    (array['रविवार','सोमवार','मंगळवार','बुधवार','गुरुवार','शुक्रवार','शनिवार'])[p_day + 1] || ' हवा आहे.', '#attendance');
end $$;

-- Admin approves / rejects a request, or sets the day directly (p_day)
create or replace function public.decide_weekly_off(p_user uuid, p_ok boolean, p_day int default null) returns void
language plpgsql security definer set search_path = public as $$
declare d int;
begin
  if not public.is_admin() then raise exception 'Only Admin can approve weekly off'; end if;
  select coalesce(p_day, weekly_off_requested) into d from public.profiles where id = p_user;
  if p_ok and d is null then raise exception 'No weekly off day to approve'; end if;
  update public.profiles
     set weekly_off = case when p_ok then d else weekly_off end,
         weekly_off_requested = null, weekly_off_req_at = null
   where id = p_user;
  perform public.notify(p_user, case when p_ok then 'Weekly off मंजूर ✔' else 'Weekly off नामंजूर' end,
    case when p_ok then (array['रविवार','सोमवार','मंगळवार','बुधवार','गुरुवार','शुक्रवार','शनिवार'])[d + 1] || ' हा तुमचा साप्ताहिक सुट्टीचा दिवस.' else 'Admin शी बोलून दुसरा दिवस निवडा.' end, '#attendance');
end $$;
revoke all on function public.request_weekly_off(int) from public, anon;
grant execute on function public.request_weekly_off(int) to authenticated;
revoke all on function public.decide_weekly_off(uuid, boolean, int) from public, anon;
grant execute on function public.decide_weekly_off(uuid, boolean, int) to authenticated;

create or replace function public.leave_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text := (select coalesce(full_name, email) from public.profiles where id = new.user_id);
        dates text := to_char(new.from_date, 'DD Mon') || case when new.to_date <> new.from_date then ' – ' || to_char(new.to_date, 'DD Mon') else '' end;
begin
  if tg_op = 'INSERT' then
    perform public.notify(new.user_id, 'रजा अर्ज पाठवला', dates || ': आधी सहकाऱ्याच्या स्वीकृतीची वाट, मग Admin कडे.', '#attendance');
    perform public.notify(new.alternate_user, 'तुमच्याकडे काम: ' || who, who || ' रजेवर ' || dates || '. बाकी कामं वाचून स्वीकारा.', '#attendance');
    return new;
  end if;
  if new.handover_status is distinct from old.handover_status then
    if new.handover_status = 'accepted' then
      perform public.notify(new.user_id, 'सहकाऱ्याने काम स्वीकारलं', dates || ': अर्ज आता Admin कडे मंजुरीसाठी.', '#attendance');
      perform public.notify_admins('रजा मंजुरीसाठी: ' || who, dates || case when new.is_late then ' (उशिरा अर्ज)' else '' end, '#attendance');
    end if;
  end if;
  if new.report_at is not null and old.report_at is null then
    perform public.notify(new.user_id, 'कामांचा status आला: Confirm करा', dates || ': ' || coalesce((select full_name from public.profiles where id = new.alternate_user), 'सहकारी') || ' ने रिपोर्ट दिला. वाचून Confirm करा.', '#attendance');
  end if;
  if new.report_back_note is not null and old.report_back_note is null then
    perform public.notify(new.alternate_user, 'रिपोर्ट परत आला', who || ': ' || new.report_back_note, '#attendance');
  end if;
  if new.report_confirmed_at is not null and old.report_confirmed_at is null then
    perform public.notify_admins('रजा फायनल मंजुरीसाठी: ' || who, dates || ': हँडओव्हर रिपोर्ट confirm झाला.', '#attendance');
  end if;
  if new.final_approved_at is not null and old.final_approved_at is null then
    perform public.notify(new.user_id, 'रजा फायनल मंजूर ✔', dates || ': प्रक्रिया पूर्ण. पगारावर परिणाम नाही.', '#attendance');
  end if;
  if new.status is distinct from old.status then
    if new.status = 'approved' then
      perform public.notify(new.user_id, 'रजा मंजूर ✔', dates || coalesce(': ' || new.approve_note, '') || '. रजेच्या दिवशी संध्याकाळी ' || coalesce((select full_name from public.profiles where id = new.alternate_user), 'सहकारी') || ' कामांचा status टाकेल, तुम्ही confirm कराल, मग Admin ची फायनल मंजुरी.', '#attendance');
      perform public.notify(new.alternate_user, 'रजा मंजूर: ' || who || ' चं काम तुमच्याकडे', dates || '. रजेच्या दिवशी संध्याकाळी प्रत्येक कामाचा status (डन / पेंडिंग) टाकून रिपोर्ट सबमिट करा.', '#attendance');
    elsif new.status = 'rejected' then
      perform public.notify(new.user_id, 'रजा नामंजूर', dates || ': ' || coalesce(new.reject_reason, ''), '#attendance');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_leave_notify on public.leave_requests;
create trigger trg_leave_notify after insert or update on public.leave_requests
  for each row execute function public.leave_notify();

create or replace function public.expense_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare what text := left(coalesce(new.description, ''), 60) || ' · ₹' || new.amount;
begin
  if tg_op = 'INSERT' then
    perform public.notify_admins('खर्च मंजुरीसाठी', what, '#approvals');
    return new;
  end if;
  if new.status is distinct from old.status and new.status = 'approved' then
    perform public.notify(new.submitted_by, 'खर्च मंजूर ✔', what, '#expenses');
  elsif new.status is distinct from old.status and new.status = 'rejected' then
    perform public.notify(new.submitted_by, 'खर्च नामंजूर', what || ': ' || coalesce(new.reject_reason, ''), '#expenses');
  end if;
  if new.pay_status is distinct from old.pay_status and new.pay_status = 'paid' then
    perform public.notify(new.submitted_by, 'पैसे दिले 💰', what || ' · ' || coalesce(new.pay_method, '') || '. मिळाले असतील तर Accept करा.', '#expenses');
  end if;
  return new;
end $$;
drop trigger if exists trg_expense_notify on public.expenses;
create trigger trg_expense_notify after insert or update on public.expenses
  for each row execute function public.expense_notify();

create or replace function public.stationery_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status and new.status in ('purchased','cancelled') then
    perform public.notify(new.requested_by, case when new.status = 'purchased' then 'स्टेशनरी आणली ✔' else 'स्टेशनरी मागणी रद्द' end,
      coalesce(new.cancel_reason, ''), '#stationery');
  end if;
  return new;
end $$;
drop trigger if exists trg_stationery_notify on public.stationery_requests;
create trigger trg_stationery_notify after update on public.stationery_requests
  for each row execute function public.stationery_notify();
-- =====================================================================
--  Second Opnion – SALARY / पगार (after full-schema.sql + stationery-assets.sql)
--  Admin sets each person's monthly salary and the late-mark rule.
--  At month end the app works out the salary from attendance; the Owner/Admin
--  decides the final amount, approves, then records the payment.
--  Each employee sees only their own salary and slips (approved / paid).
--  Safe to run more than once.
-- =====================================================================

-- one row of settings
create table if not exists public.salary_settings (
  id                 int primary key default 1 check (id = 1),
  day_basis          numeric not null default 30 check (day_basis > 0),      -- per-day pay = monthly salary / this
  late_free_marks    int not null default 0 check (late_free_marks >= 0),    -- late marks allowed in a month with no cut
  late_marks_per_cut int not null default 3 check (late_marks_per_cut > 0),  -- every N late marks after that ...
  late_cut_days      numeric not null default 0.5 check (late_cut_days >= 0),-- ... cut this many days of pay
  updated_at         timestamptz not null default now()
);
insert into public.salary_settings (id) values (1) on conflict (id) do nothing;

-- monthly salary of each person
create table if not exists public.employee_salary (
  user_id        uuid primary key references public.profiles(id),
  monthly_salary numeric(12,2) not null check (monthly_salary >= 0),
  updated_at     timestamptz not null default now()
);

-- one row per person per pay cycle: the working, the final amount and the payment
create table if not exists public.salary_slips (
  id               bigint generated always as identity primary key,
  user_id          uuid not null references public.profiles(id),
  cycle_from       date not null,
  cycle_to         date not null,
  monthly_salary   numeric(12,2) not null,
  working_days     numeric not null default 0,
  present_days     numeric not null default 0,
  half_days        numeric not null default 0,
  paid_leave       numeric not null default 0,
  unpaid_leave     numeric not null default 0,
  leave_pending    numeric not null default 0,   -- leave whose process is not complete: not paid yet
  absent_days      numeric not null default 0,
  no_entry_days    numeric not null default 0,
  late_marks       numeric not null default 0,
  late_cut_days    numeric not null default 0,
  cut_days         numeric not null default 0,   -- total days of pay cut
  per_day          numeric(12,2) not null default 0,
  computed_net     numeric(12,2) not null default 0,
  other_deduction  numeric(12,2) not null default 0,  -- PF, professional tax, advance etc.
  bonus            numeric(12,2) not null default 0,
  final_amount     numeric(12,2) not null check (final_amount >= 0),  -- decided by Owner/Admin
  note             text,
  status           text not null default 'draft' check (status in ('draft','approved','paid')),
  approved_by      uuid references public.profiles(id),
  approved_at      timestamptz,
  paid_on          date,
  paid_amount      numeric(12,2),
  pay_method       text check (pay_method in ('cash','online')),
  pay_ref          text,
  paid_by          uuid references public.profiles(id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (user_id, cycle_from),
  constraint slip_paid_details check (status <> 'paid' or (paid_on is not null and paid_amount is not null and pay_method is not null))
);
create index if not exists salary_slips_user_idx on public.salary_slips(user_id, cycle_from desc);

create or replace function public.salary_slip_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if old.status = 'paid' then raise exception 'This salary is already paid'; end if;
    new.user_id := old.user_id; new.cycle_from := old.cycle_from; new.created_at := old.created_at;
    if new.status = 'approved' and old.status = 'draft' then new.approved_by := auth.uid(); new.approved_at := now(); end if;
    if new.status = 'paid' then new.paid_by := auth.uid(); if old.status = 'draft' then new.approved_by := auth.uid(); new.approved_at := now(); end if; end if;
    if new.status = 'draft' then new.approved_by := null; new.approved_at := null; end if;
  else
    new.created_at := now();
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_salary_slip_before on public.salary_slips;
create trigger trg_salary_slip_before before insert or update on public.salary_slips
  for each row execute function public.salary_slip_before();

create or replace function public.salary_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare m text := to_char(new.cycle_from, 'DD Mon') || ' – ' || to_char(new.cycle_to, 'DD Mon YYYY');
begin
  if new.status = 'paid' and (tg_op = 'INSERT' or old.status is distinct from 'paid') then
    perform public.notify(new.user_id, 'पगार जमा 💰', m || ' · ₹' || new.paid_amount || '. पगार स्लिप ॲपमध्ये डाउनलोड करा.', '#salary');
  end if;
  return new;
end $$;
drop trigger if exists trg_salary_notify on public.salary_slips;
create trigger trg_salary_notify after insert or update on public.salary_slips
  for each row execute function public.salary_notify();

drop trigger if exists trg_audit_salary_slips on public.salary_slips;
create trigger trg_audit_salary_slips after insert or update on public.salary_slips
  for each row execute function public.log_change();
drop trigger if exists trg_no_delete_salary_slips on public.salary_slips;
create trigger trg_no_delete_salary_slips before delete on public.salary_slips
  for each row execute function public.prevent_delete();
drop trigger if exists trg_audit_employee_salary on public.employee_salary;
create trigger trg_audit_employee_salary after insert or update on public.employee_salary
  for each row execute function public.log_change();

-- ---------- who can see what: Admin everything, each person only their own ----------
alter table public.salary_settings enable row level security;
alter table public.employee_salary enable row level security;
alter table public.salary_slips enable row level security;

drop policy if exists sal_set_select on public.salary_settings;
drop policy if exists sal_set_admin on public.salary_settings;
create policy sal_set_select on public.salary_settings for select to authenticated using (true);
create policy sal_set_admin on public.salary_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists emp_sal_select on public.employee_salary;
drop policy if exists emp_sal_insert on public.employee_salary;
drop policy if exists emp_sal_update on public.employee_salary;
create policy emp_sal_select on public.employee_salary for select to authenticated using (public.is_admin() or user_id = auth.uid());
create policy emp_sal_insert on public.employee_salary for insert to authenticated with check (public.is_admin());
create policy emp_sal_update on public.employee_salary for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists slip_select on public.salary_slips;
drop policy if exists slip_insert on public.salary_slips;
drop policy if exists slip_update on public.salary_slips;
create policy slip_select on public.salary_slips for select to authenticated
  using (public.is_admin() or (user_id = auth.uid() and status in ('approved','paid')));
create policy slip_insert on public.salary_slips for insert to authenticated with check (public.is_admin());
create policy slip_update on public.salary_slips for update to authenticated using (public.is_admin()) with check (public.is_admin());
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
-- =====================================================================
--  Second Opnion – EMPLOYEE DETAILS / माझी माहिती (after notices.sql)
--  Each employee fills their own details; only that person and Admin can see them.
--  PAN / Aadhaar copies go to a PRIVATE storage bucket (employee-docs), opened only
--  with short-lived signed links. Until the details are complete, an employee
--  cannot check in, apply for leave, add an expense or ask for stationery.
--  These details are NOT copied into the nightly Google Sheet backup.
--  Safe to run more than once.
-- =====================================================================
create table if not exists public.employee_profiles (
  user_id            uuid primary key references public.profiles(id) default auth.uid(),
  full_name          text,
  dob                date,
  mobile             text,
  alt_mobile         text,
  blood_group        text check (blood_group in ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
  pan_no             text,
  aadhaar_no         text,
  pan_doc_path       text,
  aadhaar_doc_path   text,
  emergency_name     text,
  emergency_relation text,
  emergency_mobile   text,
  completed_at       timestamptz,
  updated_at         timestamptz not null default now()
);

alter table public.employee_profiles add column if not exists blood_group text check (blood_group in ('A+','A-','B+','B-','AB+','AB-','O+','O-'));

create or replace function public.employee_profile_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then new.user_id := auth.uid(); end if;
  if tg_op = 'UPDATE' then new.user_id := old.user_id; end if;
  new.pan_no := upper(regexp_replace(coalesce(new.pan_no, ''), '\s', '', 'g'));
  new.aadhaar_no := regexp_replace(coalesce(new.aadhaar_no, ''), '\D', '', 'g');
  new.mobile := regexp_replace(coalesce(new.mobile, ''), '\D', '', 'g');
  new.alt_mobile := nullif(regexp_replace(coalesce(new.alt_mobile, ''), '\D', '', 'g'), '');
  new.emergency_mobile := regexp_replace(coalesce(new.emergency_mobile, ''), '\D', '', 'g');
  if new.pan_no <> '' and new.pan_no !~ '^[A-Z]{5}[0-9]{4}[A-Z]$' then raise exception 'PAN number is not valid (e.g. ABCDE1234F)'; end if;
  if new.aadhaar_no <> '' and new.aadhaar_no !~ '^[0-9]{12}$' then raise exception 'Aadhaar number must be 12 digits'; end if;
  if new.mobile <> '' and new.mobile !~ '^[0-9]{10}$' then raise exception 'Mobile number must be 10 digits'; end if;
  if new.emergency_mobile <> '' and new.emergency_mobile !~ '^[0-9]{10}$' then raise exception 'Emergency contact number must be 10 digits'; end if;
  if new.dob is not null and (new.dob > current_date - 365 * 16 or new.dob < date '1940-01-01') then raise exception 'Check the date of birth'; end if;
  new.completed_at := case when
      coalesce(trim(new.full_name),'') <> '' and new.dob is not null and new.mobile <> '' and new.blood_group is not null and new.pan_no <> '' and new.aadhaar_no <> ''
      and coalesce(new.pan_doc_path,'') <> '' and coalesce(new.aadhaar_doc_path,'') <> ''
      and coalesce(trim(new.emergency_name),'') <> '' and coalesce(trim(new.emergency_relation),'') <> '' and new.emergency_mobile <> ''
    then coalesce(case when tg_op = 'UPDATE' then old.completed_at end, now()) else null end;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_employee_profile_before on public.employee_profiles;
create trigger trg_employee_profile_before before insert or update on public.employee_profiles
  for each row execute function public.employee_profile_before();
drop trigger if exists trg_no_delete_employee_profiles on public.employee_profiles;
create trigger trg_no_delete_employee_profiles before delete on public.employee_profiles
  for each row execute function public.prevent_delete();

alter table public.employee_profiles enable row level security;
drop policy if exists eprof_select on public.employee_profiles;
drop policy if exists eprof_insert on public.employee_profiles;
drop policy if exists eprof_update on public.employee_profiles;
create policy eprof_select on public.employee_profiles for select to authenticated using (public.is_admin() or user_id = auth.uid());
create policy eprof_insert on public.employee_profiles for insert to authenticated with check (public.is_admin() or user_id = auth.uid());
create policy eprof_update on public.employee_profiles for update to authenticated
  using (public.is_admin() or user_id = auth.uid()) with check (public.is_admin() or user_id = auth.uid());

create or replace function public.profile_complete(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.employee_profiles where user_id = p_user and completed_at is not null)
$$;

-- details must be complete before leave, expenses or stationery requests (Admin is exempt)
create or replace function public.require_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and not public.profile_complete(auth.uid()) then
    raise exception 'आधी "माझी माहिती" पूर्ण करा (Complete your details first)';
  end if;
  return new;
end $$;
drop trigger if exists trg_require_profile_leave on public.leave_requests;
create trigger trg_require_profile_leave before insert on public.leave_requests for each row execute function public.require_profile();
drop trigger if exists trg_require_profile_expense on public.expenses;
create trigger trg_require_profile_expense before insert on public.expenses for each row execute function public.require_profile();
drop trigger if exists trg_require_profile_stationery on public.stationery_requests;
create trigger trg_require_profile_stationery before insert on public.stationery_requests for each row execute function public.require_profile();

-- attendance too: no check-in until the details are complete (those days count as absent / no entry)
create or replace function public.require_profile_checkin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.check_in is not null and (tg_op = 'INSERT' or old.check_in is null)
     and not public.is_admin() and not public.profile_complete(new.user_id) then
    raise exception 'आधी "माझी माहिती" पूर्ण करा, मगच हजेरी लागेल (Complete your details first)';
  end if;
  return new;
end $$;
drop trigger if exists trg_require_profile_checkin on public.attendance;
create trigger trg_require_profile_checkin before insert or update on public.attendance for each row execute function public.require_profile_checkin();

-- Admin sends a reminder to people whose details are not complete
create or replace function public.profile_remind(p_users uuid[]) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.is_admin() then raise exception 'Only Admin can send reminders'; end if;
  insert into public.notifications (user_id, title, body, link)
  select p.id, '⚠ माझी माहिती पूर्ण करा', 'तुमची माहिती (ब्लड ग्रुपसह) आणि PAN / आधार अपलोड केल्याशिवाय हजेरी लागणार नाही, आणि रजा, खर्च किंवा स्टेशनरी अर्ज करता येणार नाही.', '#profile'
    from public.profiles p where p.id = any(p_users) and p.active and not public.profile_complete(p.id);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.profile_remind(uuid[]) from public, anon;
grant execute on function public.profile_remind(uuid[]) to authenticated;

-- private bucket for PAN / Aadhaar copies: path is <user id>/<file>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('employee-docs', 'employee-docs', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public = false;
drop policy if exists edocs_insert on storage.objects;
drop policy if exists edocs_select on storage.objects;
create policy edocs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'employee-docs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
create policy edocs_select on storage.objects for select to authenticated
  using (bucket_id = 'employee-docs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
-- =====================================================================
--  Second Opnion – TODAY'S TEAM ATTENDANCE FOR EVERYONE + SITE VISITS + WORK REPORT:
--  works written on arrival (one per line), and Done / Pending for each work when leaving the site
--  (after employee-profile.sql)
--  The dashboard shows everyone who is present, late, outside, on leave, on weekly off
--  or absent today. Non-admins get only this: no photos, location, notes or reasons.
--  Safe to run more than once.
-- =====================================================================

-- Work items at a site: on arrival (or when checking in at a registration office / outside)
-- each line of "why I came here" becomes one item; when leaving, every item gets Done or Pending.
create table if not exists public.visit_items (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles(id),
  att_date    date not null,
  move_id     bigint references public.attendance_moves(id),
  place_mode  text,
  place_name  text,
  task        text not null,
  status      text check (status in ('done','pending')),
  status_at   timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists visit_items_user_idx on public.visit_items(user_id, att_date);
alter table public.visit_items enable row level security;
drop policy if exists vitems_select on public.visit_items;
create policy vitems_select on public.visit_items for select to authenticated using (public.is_admin() or user_id = auth.uid());
-- no insert/update policy: rows are made by the triggers below and changed only by att_visit_status()
drop trigger if exists trg_audit_visit_items on public.visit_items;
create trigger trg_audit_visit_items after insert or update on public.visit_items for each row execute function public.log_change();
drop trigger if exists trg_no_delete_visit_items on public.visit_items;
create trigger trg_no_delete_visit_items before delete on public.visit_items for each row execute function public.prevent_delete();

create or replace function public.visit_items_from_move() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'reach' and coalesce(new.place_mode, 'office') <> 'office' then
    insert into public.visit_items (user_id, att_date, move_id, place_mode, place_name, task)
    select new.user_id, new.att_date, new.id, new.place_mode, new.place_name, trim(t)
      from regexp_split_to_table(coalesce(new.purpose, ''), E'\n') t where trim(t) <> '';
  end if;
  return new;
end $$;
drop trigger if exists trg_visit_items_move on public.attendance_moves;
create trigger trg_visit_items_move after insert on public.attendance_moves for each row execute function public.visit_items_from_move();

create or replace function public.visit_items_from_checkin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.check_in is not null and (tg_op = 'INSERT' or old.check_in is null) and coalesce(new.work_mode, 'office') <> 'office' then
    insert into public.visit_items (user_id, att_date, move_id, place_mode, place_name, task)
    select new.user_id, new.att_date, null, new.work_mode, new.place_name, trim(t)
      from regexp_split_to_table(coalesce(new.purpose, ''), E'\n') t where trim(t) <> '';
  end if;
  return new;
end $$;
drop trigger if exists trg_visit_items_checkin on public.attendance;
create trigger trg_visit_items_checkin after insert or update on public.attendance for each row execute function public.visit_items_from_checkin();

-- any site work today still without Done / Pending?
create or replace function public.att_visit_open() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.visit_items where user_id = auth.uid()
                  and att_date = (now() at time zone 'Asia/Kolkata')::date and status is null)
$$;

-- p_items: [{"id": 12, "status": "done"}, {"id": 13, "status": "pending"}] — every open item must be given
create or replace function public.att_visit_status(p_items jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Kolkata')::date; it jsonb; n int;
begin
  if jsonb_typeof(p_items) <> 'array' then raise exception 'Mark Done or Pending for each work'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce(it->>'status','') not in ('done','pending') then raise exception 'Mark Done or Pending for each work'; end if;
    update public.visit_items set status = it->>'status', status_at = now()
     where id = (it->>'id')::bigint and user_id = auth.uid() and att_date = d and status is null;
  end loop;
  select count(*) into n from public.visit_items where user_id = auth.uid() and att_date = d and status is null;
  if n > 0 then raise exception 'प्रत्येक कामाचं डन की पेंडिंग निवडा (% बाकी)', n; end if;
end $$;
revoke all on function public.att_visit_open() from public, anon;
grant execute on function public.att_visit_open() to authenticated;
revoke all on function public.att_visit_status(jsonb) from public, anon;
grant execute on function public.att_visit_status(jsonb) to authenticated;

create or replace function public.att_check_out(p_lat double precision, p_lng double precision, p_photo text, p_photo_at timestamptz)
returns public.attendance
language plpgsql security definer set search_path = public as $$
declare
  d date := (now() at time zone 'Asia/Kolkata')::date;
  r public.attendance;
begin
  if not public.is_active_user() then raise exception 'Your account is inactive'; end if;
  perform public.att_check_photo(p_lat, p_lng, p_photo);
  if public.att_visit_open() then raise exception 'इथल्या प्रत्येक कामाचं डन की पेंडिंग आधी निवडा (Mark each work Done or Pending first)'; end if;
  update public.attendance
     set check_out = now(), out_lat = p_lat, out_lng = p_lng, out_photo_path = p_photo, out_photo_at = p_photo_at
   where user_id = auth.uid() and att_date = d and check_in is not null and check_out is null
  returning * into r;
  if r.id is null then raise exception 'Please check in first (or you have already checked out today)'; end if;
  return r;
end $$;
revoke all on function public.att_check_out(double precision, double precision, text, timestamptz) from public, anon;
grant execute on function public.att_check_out(double precision, double precision, text, timestamptz) to authenticated;

-- Arrival ("Reached") photo needs "why I came here" written under it; it is saved with that entry.
create or replace function public.att_move(p_kind text, p_mode text, p_place text, p_purpose text, p_assigned text,
    p_lat double precision, p_lng double precision, p_photo text, p_photo_at timestamptz)
returns public.attendance_moves
language plpgsql security definer set search_path = public as $$
declare
  d date := (now() at time zone 'Asia/Kolkata')::date;
  last_kind text;
  last_m public.attendance_moves;
  m public.attendance_moves;
begin
  if not public.is_active_user() then raise exception 'Your account is inactive'; end if;
  perform public.att_check_photo(p_lat, p_lng, p_photo);
  if not exists (select 1 from public.attendance where user_id = auth.uid() and att_date = d and check_in is not null and check_out is null) then
    raise exception 'Please check in first';
  end if;
  select * into last_m from public.attendance_moves where user_id = auth.uid() and att_date = d order by at desc, id desc limit 1;
  last_kind := last_m.kind;
  if p_kind = 'leave' then
    if last_kind = 'leave' then raise exception 'Mark "Reached" for the last place first'; end if;
    if public.att_visit_open() then raise exception 'इथल्या प्रत्येक कामाचं डन की पेंडिंग आधी निवडा (Mark each work Done or Pending first)'; end if;
    if p_mode not in ('office','reg_office','outside') then raise exception 'Choose where you are going'; end if;
    if coalesce(trim(p_purpose),'') = '' or coalesce(trim(p_assigned),'') = '' then raise exception 'Purpose and who gave the work are required'; end if;
    insert into public.attendance_moves (user_id, att_date, kind, place_mode, place_name, purpose, assigned_by, lat, lng, photo_path, photo_at)
    values (auth.uid(), d, 'leave', p_mode, p_place, p_purpose, p_assigned, p_lat, p_lng, p_photo, p_photo_at) returning * into m;
  elsif p_kind = 'reach' then
    if coalesce(last_kind,'') <> 'leave' then raise exception 'Nothing to mark as reached'; end if;
    if coalesce(trim(p_purpose),'') = '' then raise exception 'इथली कामं लिहा (Write the work you came here for)'; end if;
    insert into public.attendance_moves (user_id, att_date, kind, place_mode, place_name, purpose, assigned_by, lat, lng, photo_path, photo_at)
    values (auth.uid(), d, 'reach', last_m.place_mode, last_m.place_name, trim(p_purpose), last_m.assigned_by, p_lat, p_lng, p_photo, p_photo_at) returning * into m;
  else
    raise exception 'Unknown entry';
  end if;
  return m;
end $$;
revoke all on function public.att_move(text, text, text, text, text, double precision, double precision, text, timestamptz) from public, anon;
grant execute on function public.att_move(text, text, text, text, text, double precision, double precision, text, timestamptz) to authenticated;

-- Admin gets a notification for every attendance step of an employee: check-in, leaving for a place,
-- reaching (with the work written there), Done / Pending of each work, and check-out.
create or replace function public.notify_admins_except_me(p_title text, p_body text, p_link text)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, title, body, link)
  select id, p_title, p_body, p_link from public.profiles where role = 'admin' and active and id is distinct from auth.uid();
$$;
revoke all on function public.notify_admins_except_me(text, text, text) from public, anon, authenticated;

create or replace function public.att_place_text(p_mode text, p_name text) returns text
language sql immutable as $$
  select case p_mode when 'office' then 'Office' when 'reg_office' then 'Reg. office' when 'outside' then 'Outside' else coalesce(p_mode, '') end
         || coalesce(' · ' || nullif(p_name, ''), '')
$$;

-- statuses given in the last few minutes (when leaving a place), as one line
create or replace function public.att_recent_status_text(p_user uuid, p_date date) returns text
language sql stable security definer set search_path = public as $$
  select string_agg(case status when 'done' then '✅ ' else '⏳ ' end || task, ', ' order by id)
    from public.visit_items where user_id = p_user and att_date = p_date and status_at > now() - interval '15 minutes'
$$;

create or replace function public.att_notify_admin() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text := (select coalesce(full_name, email) from public.profiles where id = new.user_id);
        t text := to_char(now() at time zone 'Asia/Kolkata', 'HH12:MI AM');
        st text;
begin
  if new.check_in is not null and (tg_op = 'INSERT' or old.check_in is null) then
    perform public.notify_admins_except_me('✅ ' || who || ' हजर · ' || t ||
        case when (new.check_in at time zone 'Asia/Kolkata')::time >= time '10:15:00' then ' (उशिरा)' else '' end,
      public.att_place_text(new.work_mode, new.place_name) || coalesce(' · ' || nullif(replace(new.purpose, E'\n', ', '), ''), '') || ' · फोटो आणि location सह', '#attendance');
  end if;
  if tg_op = 'UPDATE' and new.check_out is not null and old.check_out is null then
    st := public.att_recent_status_text(new.user_id, new.att_date);
    perform public.notify_admins_except_me('🏁 ' || who || ' Out · ' || t, coalesce('कामं: ' || st, 'फोटो आणि location सह'), '#attendance');
  end if;
  return new;
end $$;
drop trigger if exists trg_att_notify_admin on public.attendance;
create trigger trg_att_notify_admin after insert or update on public.attendance
  for each row execute function public.att_notify_admin();

create or replace function public.move_notify_admin() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text := (select coalesce(full_name, email) from public.profiles where id = new.user_id);
        t text := to_char(now() at time zone 'Asia/Kolkata', 'HH12:MI AM');
        st text;
begin
  if new.kind = 'leave' then
    st := public.att_recent_status_text(new.user_id, new.att_date);
    perform public.notify_admins_except_me('🚶 ' || who || ' निघाले → ' || public.att_place_text(new.place_mode, new.place_name) || ' · ' || t,
      coalesce(new.purpose, '') || coalesce(' · काम सांगितलं: ' || new.assigned_by, '') || coalesce(' · मागची कामं: ' || st, ''), '#attendance');
  elsif new.kind = 'reach' then
    perform public.notify_admins_except_me('📍 ' || who || ' पोचले: ' || public.att_place_text(new.place_mode, new.place_name) || ' · ' || t,
      'कामं: ' || replace(coalesce(new.purpose, ''), E'\n', ', ') || ' · फोटो आणि location सह', '#attendance');
  end if;
  return new;
end $$;
drop trigger if exists trg_move_notify_admin on public.attendance_moves;
create trigger trg_move_notify_admin after insert on public.attendance_moves
  for each row execute function public.move_notify_admin();

-- Work report for everyone: every work item of a day with who entered it, who gave the work,
-- the place, the time and the photo. Attendance / site photos are visible to the whole team.
create or replace function public.team_work(p_date date)
returns table (id bigint, user_id uuid, task text, status text, status_at timestamptz, place_mode text, place_name text,
               assigned_by text, at timestamptz, photo_path text)
language sql stable security definer set search_path = public as $$
  select v.id, v.user_id, v.task, v.status, v.status_at, v.place_mode, v.place_name,
         coalesce(m.assigned_by, a.assigned_by), coalesce(m.at, a.check_in), coalesce(m.photo_path, a.att_photo_path)
    from public.visit_items v
    left join public.attendance_moves m on m.id = v.move_id
    left join public.attendance a on v.move_id is null and a.user_id = v.user_id and a.att_date = v.att_date
   where public.is_active_user() and v.att_date = p_date
   order by coalesce(m.at, a.check_in), v.id
$$;
revoke all on function public.team_work(date) from public, anon;
grant execute on function public.team_work(date) to authenticated;

-- today's attendance for everyone now also gives the place and the photo
drop function if exists public.team_today();
create or replace function public.team_today()
returns table (user_id uuid, status text, check_in timestamptz, work_mode text, place_name text, att_photo_path text, check_out timestamptz)
language sql stable security definer set search_path = public as $$
  select a.user_id,
         case when a.status in ('paid_leave','unpaid_leave','half_day','leave_pending') then 'leave' else a.status end,
         a.check_in, a.work_mode, a.place_name, a.att_photo_path, a.check_out
    from public.attendance a
   where public.is_active_user()
     and a.att_date = (now() at time zone 'Asia/Kolkata')::date
$$;
revoke all on function public.team_today() from public, anon;
grant execute on function public.team_today() to authenticated;

-- same for photos kept in Supabase storage (when Drive is not set up): check-in / site photos open to the team
drop policy if exists bills_select_team_att on storage.objects;
create policy bills_select_team_att on storage.objects for select to authenticated
  using (bucket_id = 'bills' and public.is_active_user() and name ~ '-(in|checkin|leave|reach|out)-[0-9]+\.jpg$');
-- =====================================================================
--  Second Opnion – SO Team polish (Dec 30): names, income, company assets
--  (after team-today.sql). Safe to run more than once.
-- =====================================================================

-- 1) NAMES: show the person's real name (first + last), not the email.
--    The name typed in "माझी माहिती" becomes the app name; anyone can also set their own name.
create or replace function public.sync_name_from_details() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(new.full_name), '') <> '' then
    update public.profiles set full_name = trim(new.full_name) where id = new.user_id and full_name is distinct from trim(new.full_name);
  end if;
  return new;
end $$;
drop trigger if exists trg_sync_name_from_details on public.employee_profiles;
create trigger trg_sync_name_from_details after insert or update on public.employee_profiles
  for each row execute function public.sync_name_from_details();

create or replace function public.set_my_name(p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if length(trim(coalesce(p_name, ''))) < 3 then raise exception 'Write your first and last name'; end if;
  update public.profiles set full_name = trim(p_name) where id = auth.uid();
end $$;
revoke all on function public.set_my_name(text) from public, anon;
grant execute on function public.set_my_name(text) to authenticated;

-- names already filled in "माझी माहिती"
update public.profiles p set full_name = trim(e.full_name)
  from public.employee_profiles e
 where e.user_id = p.id and coalesce(trim(e.full_name), '') <> '' and p.full_name is distinct from trim(e.full_name);

-- 2) INCOME: kind of work for "Other", and how much of the builder share has been paid
alter table public.incomes add column if not exists work_type text;
alter table public.incomes add column if not exists builder_paid_amount numeric(12,2) not null default 0 check (builder_paid_amount >= 0);
-- old rows marked paid count as fully paid
update public.incomes set builder_paid_amount = total_amount - office_share where builder_paid and builder_paid_amount = 0;

create or replace function public.income_paid_amount() returns trigger
language plpgsql security definer set search_path = public as $$
declare share numeric := new.total_amount - new.office_share;
begin
  if new.deal_type = 'other' and coalesce(trim(new.work_type), '') = '' then raise exception 'Write the kind of work for "Other"'; end if;
  if tg_op = 'UPDATE' and new.builder_paid_amount = old.builder_paid_amount and new.builder_paid is distinct from old.builder_paid then
    -- the old "Mark paid / Undo paid" buttons
    new.builder_paid_amount := case when new.builder_paid then share else 0 end;
  end if;
  if new.builder_paid_amount > share then raise exception 'Paid to builder (%) is more than the builder share (%)', new.builder_paid_amount, share; end if;
  new.builder_paid := share > 0 and new.builder_paid_amount >= share;
  if new.builder_paid_amount > 0 then
    new.builder_paid_on := coalesce(new.builder_paid_on, current_date);
  else
    new.builder_paid_on := null; new.builder_paid_ref := null;
  end if;
  return new;
end $$;
-- runs after trg_income_before (triggers fire in name order)
drop trigger if exists trg_income_paid_amount on public.incomes;
create trigger trg_income_paid_amount before insert or update on public.incomes
  for each row execute function public.income_paid_amount();

-- 3) COMPANY ASSETS: details that depend on the product (company, model, mobile / SIM number, charger, device info, price)
alter table public.company_assets add column if not exists company_name text;
alter table public.company_assets add column if not exists model_no text;
alter table public.company_assets add column if not exists mobile_no text;
alter table public.company_assets add column if not exists device_info text;
alter table public.company_assets add column if not exists with_charger boolean;
alter table public.company_assets add column if not exists with_mouse boolean;
alter table public.company_assets add column if not exists price numeric(12,2) check (price is null or price >= 0);
-- =====================================================================
--  Second Opnion – Notice board for everyone (after app-polish.sql)
--  Anyone in the team can post a notice; it pops up for everyone else.
--  The writer (and Admin) can see who has read it and take it down.
--  notice_notify is unchanged. Safe to run more than once.
-- =====================================================================
drop policy if exists notices_select on public.notices;
drop policy if exists notices_insert on public.notices;
drop policy if exists notices_update on public.notices;
create policy notices_select on public.notices for select to authenticated
  using (public.is_admin() or created_by = auth.uid() or (active and public.is_active_user()));
create policy notices_insert on public.notices for insert to authenticated
  with check (public.is_admin() or public.is_active_user());
create policy notices_update on public.notices for update to authenticated
  using (public.is_admin() or (created_by = auth.uid() and public.is_active_user()))
  with check (public.is_admin() or (created_by = auth.uid() and public.is_active_user()));

-- the person who wrote a notice can see who has read it
drop policy if exists nreads_select on public.notice_reads;
create policy nreads_select on public.notice_reads for select to authenticated
  using (public.is_admin() or user_id = auth.uid()
         or exists (select 1 from public.notices n where n.id = notice_id and n.created_by = auth.uid()));

-- live pop-up: send new notices over Supabase Realtime (the app also checks every 30 seconds)
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notices') then
    execute 'alter publication supabase_realtime add table public.notices';
  end if;
end $$;

-- =====================================================================
--  माझी माहिती on first login: email ID, alternate mobile and Aadhaar back side
--  become compulsory too. Until all are saved the app shows only this form.
-- =====================================================================
alter table public.employee_profiles add column if not exists email text;
alter table public.employee_profiles add column if not exists aadhaar_back_path text;

create or replace function public.employee_profile_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then new.user_id := auth.uid(); end if;
  if tg_op = 'UPDATE' then new.user_id := old.user_id; end if;
  new.pan_no := upper(regexp_replace(coalesce(new.pan_no, ''), '\s', '', 'g'));
  new.aadhaar_no := regexp_replace(coalesce(new.aadhaar_no, ''), '\D', '', 'g');
  new.mobile := regexp_replace(coalesce(new.mobile, ''), '\D', '', 'g');
  new.alt_mobile := nullif(regexp_replace(coalesce(new.alt_mobile, ''), '\D', '', 'g'), '');
  new.emergency_mobile := regexp_replace(coalesce(new.emergency_mobile, ''), '\D', '', 'g');
  new.email := nullif(lower(trim(coalesce(new.email, ''))), '');
  if new.pan_no <> '' and new.pan_no !~ '^[A-Z]{5}[0-9]{4}[A-Z]$' then raise exception 'PAN number is not valid (e.g. ABCDE1234F)'; end if;
  if new.aadhaar_no <> '' and new.aadhaar_no !~ '^[0-9]{12}$' then raise exception 'Aadhaar number must be 12 digits'; end if;
  if new.mobile <> '' and new.mobile !~ '^[0-9]{10}$' then raise exception 'Mobile number must be 10 digits'; end if;
  if new.alt_mobile is not null and new.alt_mobile !~ '^[0-9]{10}$' then raise exception 'Alternate mobile number must be 10 digits'; end if;
  if new.emergency_mobile <> '' and new.emergency_mobile !~ '^[0-9]{10}$' then raise exception 'Emergency contact number must be 10 digits'; end if;
  if new.email is not null and new.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email ID is not valid'; end if;
  if new.dob is not null and (new.dob > current_date - 365 * 16 or new.dob < date '1940-01-01') then raise exception 'Check the date of birth'; end if;
  new.completed_at := case when
      coalesce(trim(new.full_name),'') <> '' and new.dob is not null and new.mobile <> '' and new.email is not null
      and new.blood_group is not null and new.pan_no <> '' and new.aadhaar_no <> ''
      and coalesce(new.pan_doc_path,'') <> '' and coalesce(new.aadhaar_doc_path,'') <> ''
      and (coalesce(new.aadhaar_back_path,'') <> '' or new.aadhaar_doc_path ilike '%.pdf')   -- one PDF with both sides is fine
      and coalesce(trim(new.emergency_name),'') <> '' and coalesce(trim(new.emergency_relation),'') <> '' and new.emergency_mobile <> ''
    then coalesce(case when tg_op = 'UPDATE' then old.completed_at end, now()) else null end;
  new.updated_at := now();
  return new;
end $$;

-- fill the email from the login where it is empty, then re-check everyone already saved
update public.employee_profiles e set email = lower(p.email) from public.profiles p where p.id = e.user_id and e.email is null and p.email is not null;
update public.employee_profiles set updated_at = now();
-- =====================================================================
--  Second Opnion – माझी माहिती: address, joining date and passport photo
--  (after notice-profile.sql). All three become compulsory.
--  The photo (face only) is visible to the whole team so people recognise
--  each other; address, joining date, PAN and Aadhaar stay private
--  (the employee + Admin). Safe to run more than once.
-- =====================================================================
alter table public.employee_profiles add column if not exists address text;
alter table public.employee_profiles add column if not exists joining_date date;
alter table public.employee_profiles add column if not exists photo_path text;
alter table public.profiles add column if not exists photo_path text;   -- copy of the photo path that everyone can read

-- keep profiles.full_name and profiles.photo_path in step with "माझी माहिती"
create or replace function public.sync_name_from_details() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set
      full_name  = case when coalesce(trim(new.full_name), '') <> '' then trim(new.full_name) else full_name end,
      photo_path = coalesce(new.photo_path, photo_path)
   where id = new.user_id;
  return new;
end $$;

create or replace function public.employee_profile_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then new.user_id := auth.uid(); end if;
  if tg_op = 'UPDATE' then new.user_id := old.user_id; end if;
  new.pan_no := upper(regexp_replace(coalesce(new.pan_no, ''), '\s', '', 'g'));
  new.aadhaar_no := regexp_replace(coalesce(new.aadhaar_no, ''), '\D', '', 'g');
  new.mobile := regexp_replace(coalesce(new.mobile, ''), '\D', '', 'g');
  new.alt_mobile := nullif(regexp_replace(coalesce(new.alt_mobile, ''), '\D', '', 'g'), '');
  new.emergency_mobile := regexp_replace(coalesce(new.emergency_mobile, ''), '\D', '', 'g');
  new.email := nullif(lower(trim(coalesce(new.email, ''))), '');
  new.address := nullif(trim(coalesce(new.address, '')), '');
  if new.pan_no <> '' and new.pan_no !~ '^[A-Z]{5}[0-9]{4}[A-Z]$' then raise exception 'PAN number is not valid (e.g. ABCDE1234F)'; end if;
  if new.aadhaar_no <> '' and new.aadhaar_no !~ '^[0-9]{12}$' then raise exception 'Aadhaar number must be 12 digits'; end if;
  if new.mobile <> '' and new.mobile !~ '^[0-9]{10}$' then raise exception 'Mobile number must be 10 digits'; end if;
  if new.alt_mobile is not null and new.alt_mobile !~ '^[0-9]{10}$' then raise exception 'Alternate mobile number must be 10 digits'; end if;
  if new.emergency_mobile <> '' and new.emergency_mobile !~ '^[0-9]{10}$' then raise exception 'Emergency contact number must be 10 digits'; end if;
  if new.email is not null and new.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email ID is not valid'; end if;
  if new.dob is not null and (new.dob > current_date - 365 * 16 or new.dob < date '1940-01-01') then raise exception 'Check the date of birth'; end if;
  if new.joining_date is not null and (new.joining_date > current_date + 90 or new.joining_date < date '2015-01-01') then raise exception 'Check the joining date'; end if;
  if new.photo_path is not null and new.photo_path !~ ('^' || new.user_id::text || '/photo-') then raise exception 'Photo path is not valid'; end if;
  new.completed_at := case when
      coalesce(trim(new.full_name),'') <> '' and new.dob is not null and new.mobile <> '' and new.email is not null
      and new.blood_group is not null and new.pan_no <> '' and new.aadhaar_no <> ''
      and coalesce(new.pan_doc_path,'') <> '' and coalesce(new.aadhaar_doc_path,'') <> ''
      and (coalesce(new.aadhaar_back_path,'') <> '' or new.aadhaar_doc_path ilike '%.pdf')
      and coalesce(trim(new.emergency_name),'') <> '' and coalesce(trim(new.emergency_relation),'') <> '' and new.emergency_mobile <> ''
      and new.address is not null and new.joining_date is not null and coalesce(new.photo_path,'') <> ''
    then coalesce(case when tg_op = 'UPDATE' then old.completed_at end, now()) else null end;
  new.updated_at := now();
  return new;
end $$;

-- the team can open each other's passport photo (files named <user>/photo-...), nothing else in that bucket
drop policy if exists edocs_select_photo on storage.objects;
create policy edocs_select_photo on storage.objects for select to authenticated
  using (bucket_id = 'employee-docs' and storage.filename(name) like 'photo-%' and public.is_active_user());

-- re-check everyone already saved (they will be asked for the 3 new things)
update public.employee_profiles set updated_at = now();
-- =====================================================================
--  Second Opnion – "No attendance" per person (after profile-photo.sql)
--  For the owner and the HR head: never absent or late, left out of the
--  attendance counts and report, no attendance pay cut, no check-in needed.
--  Only Admin can set it (profiles_update is admin-only). Safe to run again.
-- =====================================================================
alter table public.profiles add column if not exists no_attendance boolean not null default false;
-- =====================================================================
--  Second Opnion – working office per person (after no-attendance.sql)
--  Admin sets it on the Team page. Defaults asked for on 30 Dec:
--  Priya Thor → Karvenagar, everyone else → Bhugaon. Safe to run again.
-- =====================================================================
alter table public.profiles add column if not exists work_location text default 'Bhugaon office / भुगाव';
update public.profiles set work_location = 'Bhugaon office / भुगाव' where work_location is null;
update public.profiles set work_location = 'Karvenagar office / कर्वेनगर' where lower(email) = 'thorpriya221@gmail.com';

-- an employee can change their own working office (only to one of the two offices)
create or replace function public.set_my_work_location(p_location text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_location not in ('Karvenagar office / कर्वेनगर', 'Bhugaon office / भुगाव') then raise exception 'Choose Karvenagar or Bhugaon'; end if;
  update public.profiles set work_location = p_location where id = auth.uid();
end $$;
revoke all on function public.set_my_work_location(text) from public, anon;
grant execute on function public.set_my_work_location(text) to authenticated;
-- =====================================================================
--  Second Opnion – address on attendance (after work-location.sql)
--  The Google-style address printed on the attendance photo is also saved,
--  so it comes in the Excel report and the Sheet backup. Safe to run again.
-- =====================================================================
alter table public.attendance add column if not exists in_address text;
alter table public.attendance add column if not exists out_address text;
alter table public.attendance_moves add column if not exists address text;

-- called by the app right after check in / out / leave / reach, for the person's own latest entry today
create or replace function public.att_set_address(p_kind text, p_address text) returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Kolkata')::date; a text := left(nullif(trim(coalesce(p_address, '')), ''), 300);
begin
  if a is null then return; end if;
  if p_kind = 'in' then
    update public.attendance set in_address = a where user_id = auth.uid() and att_date = d;
  elsif p_kind = 'out' then
    update public.attendance set out_address = a where user_id = auth.uid() and att_date = d;
  elsif p_kind in ('leave', 'reach') then
    update public.attendance_moves set address = a
     where id = (select id from public.attendance_moves where user_id = auth.uid() and att_date = d and kind = p_kind order by at desc, id desc limit 1);
  end if;
end $$;
revoke all on function public.att_set_address(text, text) from public, anon;
grant execute on function public.att_set_address(text, text) to authenticated;
-- =====================================================================
--  Second Opnion – SIM card asset: photo optional (asked on 31 Dec)
--  Every other asset still needs a photo. Safe to run again.
-- =====================================================================
alter table public.company_assets alter column photo_path drop not null;
alter table public.company_assets drop constraint if exists company_assets_photo_needed;
alter table public.company_assets add constraint company_assets_photo_needed
  check (photo_path is not null or lower(coalesce(category, '')) like 'sim%');
-- =====================================================================
--  Second Opnion – asset Return / Handover list (after the asset_handovers
--  table and asset_handover_start / asset_handover_decide, applied 31 Dec).
--  my_handovers(): the handovers I gave, I must accept, or (Admin) all,
--  with the asset's name, so an employee still sees "Returned ✔ accepted"
--  after the item has gone back to the company. Safe to run again.
-- =====================================================================
create or replace function public.my_handovers()
returns table (id bigint, asset_id bigint, asset_name text, category text, from_user uuid, to_user uuid, note text,
               status text, reply_note text, created_by uuid, created_at timestamptz, decided_by uuid, decided_at timestamptz)
language sql stable security definer set search_path = public as $$
  select h.id, h.asset_id, a.asset_name, a.category, h.from_user, h.to_user, h.note,
         h.status, h.reply_note, h.created_by, h.created_at, h.decided_by, h.decided_at
    from public.asset_handovers h join public.company_assets a on a.id = h.asset_id
   where auth.uid() is not null
     and (public.is_viewer() or h.from_user = auth.uid() or h.to_user = auth.uid() or h.created_by = auth.uid()
          or (h.to_user is null and public.is_admin()))
   order by h.created_at desc
   limit 300;
$$;
revoke all on function public.my_handovers() from public, anon;
grant execute on function public.my_handovers() to authenticated;
-- =====================================================================
--  Second Opnion – employee details: once complete, changes need Admin's OK
--  (asked on 31 Dec). The employee sends a change request; Admin approves
--  or rejects it; Admin can still edit directly. Safe to run again.
-- =====================================================================
create table if not exists public.employee_profile_changes (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references public.profiles(id),
  data         jsonb not null,
  status       text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  reject_note  text,
  created_at   timestamptz not null default now(),
  decided_by   uuid references public.profiles(id),
  decided_at   timestamptz
);
create unique index if not exists ep_changes_one_pending on public.employee_profile_changes(user_id) where status = 'pending';
alter table public.employee_profile_changes enable row level security;
revoke all on public.employee_profile_changes from anon;
revoke insert, update, delete, truncate on public.employee_profile_changes from authenticated;
grant select on public.employee_profile_changes to authenticated;
drop policy if exists ep_changes_select on public.employee_profile_changes;
create policy ep_changes_select on public.employee_profile_changes for select to authenticated
  using (public.is_admin() or user_id = auth.uid());
drop trigger if exists trg_audit_ep_changes on public.employee_profile_changes;
create trigger trg_audit_ep_changes after insert or update on public.employee_profile_changes for each row execute function public.log_change();
drop trigger if exists trg_no_delete_ep_changes on public.employee_profile_changes;
create trigger trg_no_delete_ep_changes before delete on public.employee_profile_changes for each row execute function public.prevent_delete();

-- once the details are complete, only Admin (or an approved request) can change them
create or replace function public.eprof_lock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() and old.completed_at is not null then
    raise exception 'माहिती बदलण्यासाठी Admin ची मंजुरी लागते. "बदलाची विनंती" पाठवा.';
  end if;
  return new;
end $$;
revoke execute on function public.eprof_lock() from public, anon, authenticated;
drop trigger if exists trg_eprof_lock on public.employee_profiles;
create trigger trg_eprof_lock before update on public.employee_profiles for each row execute function public.eprof_lock();

-- the employee sends the fields they want changed
create or replace function public.ep_change_request(p_data jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare k text; d jsonb := '{}'::jsonb; nid bigint; who text;
  allowed text[] := array['full_name','dob','mobile','alt_mobile','blood_group','pan_no','aadhaar_no','email','address','joining_date',
                          'emergency_name','emergency_relation','emergency_mobile','pan_doc_path','aadhaar_doc_path','aadhaar_back_path','photo_path','work_location'];
begin
  if not public.is_active_user() then raise exception 'Your account is inactive'; end if;
  for k in select jsonb_object_keys(coalesce(p_data, '{}'::jsonb)) loop
    if k = any(allowed) then d := d || jsonb_build_object(k, p_data->k); end if;
  end loop;
  if d = '{}'::jsonb then raise exception 'काहीच बदल नाही'; end if;
  for k in select unnest(array['pan_doc_path','aadhaar_doc_path','aadhaar_back_path','photo_path']) loop
    if d ? k and (d->>k) !~ ('^' || auth.uid()::text || '/') then raise exception 'File path is not valid'; end if;
  end loop;
  if d ? 'work_location' and (d->>'work_location') not in ('Karvenagar office / कर्वेनगर', 'Bhugaon office / भुगाव') then raise exception 'Choose Karvenagar or Bhugaon'; end if;
  if exists (select 1 from public.employee_profile_changes where user_id = auth.uid() and status = 'pending') then
    raise exception 'तुमची आधीची विनंती अजून Admin कडे बाकी आहे';
  end if;
  insert into public.employee_profile_changes (user_id, data) values (auth.uid(), d) returning id into nid;
  select coalesce(full_name, email) into who from public.profiles where id = auth.uid();
  perform public.notify_admins('माहिती बदलाची विनंती: ' || who, 'Team details मध्ये पाहून Approve किंवा Reject करा.', '#profile');
  return nid;
end $$;
revoke all on function public.ep_change_request(jsonb) from public, anon;
grant execute on function public.ep_change_request(jsonb) to authenticated;

-- Admin approves (applies the change) or rejects; the employee can cancel their own pending request
create or replace function public.ep_change_decide(p_id bigint, p_ok boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare c public.employee_profile_changes; d jsonb;
begin
  select * into c from public.employee_profile_changes where id = p_id and status = 'pending' for update;
  if c.id is null then raise exception 'This request is not pending'; end if;
  if not public.is_admin() then
    if c.user_id = auth.uid() and not p_ok then
      update public.employee_profile_changes set status = 'cancelled', decided_by = auth.uid(), decided_at = now() where id = p_id;
      return;
    end if;
    raise exception 'Only Admin can approve';
  end if;
  if not p_ok and coalesce(trim(p_note), '') = '' then raise exception 'नाकारण्याचं कारण लिहा'; end if;
  d := c.data;
  if p_ok then
    update public.employee_profiles set
      full_name = case when d ? 'full_name' then nullif(d->>'full_name','') else full_name end,
      dob = case when d ? 'dob' then nullif(d->>'dob','')::date else dob end,
      mobile = case when d ? 'mobile' then nullif(d->>'mobile','') else mobile end,
      alt_mobile = case when d ? 'alt_mobile' then nullif(d->>'alt_mobile','') else alt_mobile end,
      blood_group = case when d ? 'blood_group' then nullif(d->>'blood_group','') else blood_group end,
      pan_no = case when d ? 'pan_no' then nullif(upper(d->>'pan_no'),'') else pan_no end,
      aadhaar_no = case when d ? 'aadhaar_no' then nullif(d->>'aadhaar_no','') else aadhaar_no end,
      email = case when d ? 'email' then nullif(d->>'email','') else email end,
      address = case when d ? 'address' then nullif(d->>'address','') else address end,
      joining_date = case when d ? 'joining_date' then nullif(d->>'joining_date','')::date else joining_date end,
      emergency_name = case when d ? 'emergency_name' then nullif(d->>'emergency_name','') else emergency_name end,
      emergency_relation = case when d ? 'emergency_relation' then nullif(d->>'emergency_relation','') else emergency_relation end,
      emergency_mobile = case when d ? 'emergency_mobile' then nullif(d->>'emergency_mobile','') else emergency_mobile end,
      pan_doc_path = case when d ? 'pan_doc_path' then d->>'pan_doc_path' else pan_doc_path end,
      aadhaar_doc_path = case when d ? 'aadhaar_doc_path' then d->>'aadhaar_doc_path' else aadhaar_doc_path end,
      aadhaar_back_path = case when d ? 'aadhaar_back_path' then d->>'aadhaar_back_path' else aadhaar_back_path end,
      photo_path = case when d ? 'photo_path' then d->>'photo_path' else photo_path end
    where user_id = c.user_id;
    if d ? 'work_location' then update public.profiles set work_location = d->>'work_location' where id = c.user_id; end if;
  end if;
  update public.employee_profile_changes set status = case when p_ok then 'approved' else 'rejected' end,
    reject_note = nullif(trim(p_note), ''), decided_by = auth.uid(), decided_at = now() where id = p_id;
  perform public.notify(c.user_id, case when p_ok then 'माहितीतला बदल मंजूर ✔' else 'माहितीतला बदल नाकारला' end,
    case when p_ok then 'तुमची नवी माहिती सेव्ह झाली.' else 'कारण: ' || trim(p_note) end, '#profile');
end $$;
revoke all on function public.ep_change_decide(bigint, boolean, text) from public, anon;
grant execute on function public.ep_change_decide(bigint, boolean, text) to authenticated;
-- =====================================================================
--  Second Opnion – site change during the day, and Check Out from another place
--  (asked on 31 Dec). Safe to run again.
--  • "साईट बदल": the employee gives a reason; the owner (Abhijeet Mohite) gets a notification at once.
--  • At the new site they Check In again (the "reach" step), then Check Out from there.
--  • Check Out far from the last place, without a site change: the app asks why;
--    the reason goes to the owner for approval.
-- =====================================================================
alter table public.profiles add column if not exists is_owner boolean not null default false;
update public.profiles set is_owner = true where lower(email) = 'secondopnion@gmail.com';

create or replace function public.notify_owners(p_title text, p_body text, p_link text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles where is_owner and active) then
    insert into public.notifications (user_id, title, body, link)
      select id, p_title, p_body, p_link from public.profiles where is_owner and active;
  else
    perform public.notify_admins(p_title, p_body, p_link);
  end if;
end $$;
revoke all on function public.notify_owners(text, text, text) from public, anon, authenticated;

-- a site change needs a reason, and tells the owner straight away
create or replace function public.att_move_site_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text;
begin
  if new.kind = 'leave' then
    if coalesce(trim(new.purpose), '') = '' then raise exception 'साईट बदलण्याचं कारण लिहा'; end if;
    select coalesce(full_name, email) into who from public.profiles where id = new.user_id;
    perform public.notify_owners('साईट बदल: ' || who,
      who || ' आता ' || coalesce(nullif(trim(new.place_name), ''), new.place_mode, 'दुसऱ्या ठिकाणी') || ' इथे जात आहेत. कारण: ' || trim(new.purpose), '#attendance');
  end if;
  return new;
end $$;
revoke execute on function public.att_move_site_change() from public, anon, authenticated;
drop trigger if exists trg_att_move_site_change on public.attendance_moves;
create trigger trg_att_move_site_change after insert on public.attendance_moves
  for each row execute function public.att_move_site_change();

-- Check Out from another place: reason and owner's approval
alter table public.attendance add column if not exists out_review text check (out_review in ('pending','approved','rejected'));
alter table public.attendance add column if not exists out_reason text;
alter table public.attendance add column if not exists out_distance_m integer;
alter table public.attendance add column if not exists out_review_note text;
alter table public.attendance add column if not exists out_reviewed_by uuid references public.profiles(id);
alter table public.attendance add column if not exists out_reviewed_at timestamptz;

create or replace function public.att_out_review_request(p_reason text, p_distance_m integer default null) returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Kolkata')::date; r public.attendance; who text;
begin
  if coalesce(trim(p_reason), '') = '' then raise exception 'दुसऱ्या ठिकाणाहून Out का करताय ते लिहा'; end if;
  update public.attendance set out_review = 'pending', out_reason = left(trim(p_reason), 1000), out_distance_m = p_distance_m,
         out_review_note = null, out_reviewed_by = null, out_reviewed_at = null
   where user_id = auth.uid() and att_date = d and check_out is not null
  returning * into r;
  if r.id is null then raise exception 'Check Out आधी करा'; end if;
  select coalesce(full_name, email) into who from public.profiles where id = auth.uid();
  perform public.notify_owners('मंजुरी: ' || who || ' चा Out दुसऱ्या ठिकाणाहून',
    who || ' यांनी आज साईट बदल न करता दुसऱ्या ठिकाणाहून Out केलं' || coalesce(' (सुमारे ' || round(p_distance_m / 1000.0, 1) || ' km दूर)', '') || '. कारण: ' || trim(p_reason) || '. Attendance मध्ये Approve किंवा Reject करा.', '#attendance');
end $$;
revoke all on function public.att_out_review_request(text, integer) from public, anon;
grant execute on function public.att_out_review_request(text, integer) to authenticated;

create or replace function public.att_out_review_decide(p_id bigint, p_ok boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.attendance;
begin
  if not (public.is_admin() or exists (select 1 from public.profiles where id = auth.uid() and is_owner and active)) then
    raise exception 'Only the owner or Admin can approve'; end if;
  if not p_ok and coalesce(trim(p_note), '') = '' then raise exception 'नाकारण्याचं कारण लिहा'; end if;
  update public.attendance set out_review = case when p_ok then 'approved' else 'rejected' end,
         out_review_note = nullif(trim(p_note), ''), out_reviewed_by = auth.uid(), out_reviewed_at = now()
   where id = p_id and out_review = 'pending'
  returning * into r;
  if r.id is null then raise exception 'This Check Out is not waiting for approval'; end if;
  perform public.notify(r.user_id, case when p_ok then 'तुमचा Out मंजूर ✔' else 'तुमचा Out नाकारला' end,
    to_char(r.att_date, 'DD Mon') || case when p_ok then '' else ' · कारण: ' || trim(p_note) end, '#attendance');
end $$;
revoke all on function public.att_out_review_decide(bigint, boolean, text) from public, anon;
grant execute on function public.att_out_review_decide(bigint, boolean, text) to authenticated;
-- Site change: only the owner's "साईट बदल" notification goes out (trg_att_move_site_change).
-- The old "🚶 निघाले" notification to all admins is switched off. "📍 पोचले" stays.
create or replace function public.move_notify_admin() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text := (select coalesce(full_name, email) from public.profiles where id = new.user_id);
        t text := to_char(now() at time zone 'Asia/Kolkata', 'HH12:MI AM');
begin
  if new.kind = 'reach' then
    perform public.notify_admins_except_me('📍 ' || who || ' पोचले: ' || public.att_place_text(new.place_mode, new.place_name) || ' · ' || t,
      'कामं: ' || replace(coalesce(new.purpose, ''), E'\n', ', ') || ' · फोटो आणि location सह', '#attendance');
  end if;
  return new;
end $$;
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

-- app error log (insert own, admin reads) – helps find why an upload failed
create table if not exists public.client_errors (
  id bigserial primary key,
  user_id uuid not null default auth.uid() references public.profiles(id),
  at timestamptz not null default now(),
  context text check (length(context) <= 80),
  message text check (length(message) <= 1000),
  agent text check (length(agent) <= 300)
);
alter table public.client_errors enable row level security;
drop policy if exists ce_insert on public.client_errors;
create policy ce_insert on public.client_errors for insert to authenticated with check (user_id = auth.uid());
drop policy if exists ce_admin on public.client_errors;
create policy ce_admin on public.client_errors for select to authenticated using (public.is_admin());
grant insert, select on public.client_errors to authenticated;
grant usage on sequence public.client_errors_id_seq to authenticated;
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

-- per person: never marked late from a date (Admin → Team → "⏰ No late mark")
alter table public.profiles add column if not exists no_late_from date;
-- att_notify_admin: "(उशिरा)" is left out for such a person (see migration no_late_mark_per_person)
-- Missed punch / time adjust: the employee sends a request, Admin approves, only then the attendance changes.
create table if not exists public.attendance_fixes (
  id bigserial primary key,
  user_id uuid not null default auth.uid() references public.profiles(id),
  att_date date not null,
  req_in time,
  req_out time,
  old_in timestamptz,
  old_out timestamptz,
  reason text not null check (length(trim(reason)) between 3 and 1000),
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  decide_note text,
  created_at timestamptz not null default now(),
  check (req_in is not null or req_out is not null),
  check (req_in is null or req_out is null or req_out > req_in)
);
create unique index if not exists attendance_fixes_one_pending on public.attendance_fixes (user_id, att_date) where status = 'pending';
alter table public.attendance_fixes enable row level security;
drop policy if exists af_select on public.attendance_fixes;
create policy af_select on public.attendance_fixes for select to authenticated using (user_id = auth.uid() or public.is_admin());
grant select on public.attendance_fixes to authenticated;
drop trigger if exists trg_no_delete_attendance_fixes on public.attendance_fixes;
create trigger trg_no_delete_attendance_fixes before delete on public.attendance_fixes for each row execute function public.prevent_delete();

alter table public.attendance add column if not exists fixed_by uuid references public.profiles(id);
alter table public.attendance add column if not exists fixed_at timestamptz;

create or replace function public.att_fix_request(p_date date, p_in text, p_out text, p_reason text) returns bigint
language plpgsql security definer set search_path = public as $$
declare d0 date := (now() at time zone 'Asia/Kolkata')::date; r public.attendance; nid bigint; who text;
        tin time := nullif(trim(coalesce(p_in, '')), '')::time; tout time := nullif(trim(coalesce(p_out, '')), '')::time;
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if p_date is null or p_date > d0 then raise exception 'आजची किंवा मागची तारीख निवडा'; end if;
  if p_date < d0 - 31 then raise exception 'फक्त मागच्या 31 दिवसांतली तारीख निवडता येते'; end if;
  if tin is null and tout is null then raise exception 'In किंवा Out ची वेळ लिहा'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'कारण लिहा'; end if;
  if p_date = d0 and ((tin is not null and tin > (now() at time zone 'Asia/Kolkata')::time) or (tout is not null and tout > (now() at time zone 'Asia/Kolkata')::time)) then
    raise exception 'पुढची वेळ टाकता येत नाही'; end if;
  select * into r from public.attendance where user_id = auth.uid() and att_date = p_date;
  if tin is null and r.check_in is null then raise exception 'त्या दिवशी In नाही, म्हणून In ची वेळ पण लिहा'; end if;
  if exists (select 1 from public.attendance_fixes where user_id = auth.uid() and att_date = p_date and status = 'pending') then
    raise exception 'या तारखेची विनंती आधीच मंजुरीसाठी आहे'; end if;
  insert into public.attendance_fixes (user_id, att_date, req_in, req_out, old_in, old_out, reason)
    values (auth.uid(), p_date, tin, tout, r.check_in, r.check_out, left(trim(p_reason), 1000)) returning id into nid;
  select coalesce(full_name, email) into who from public.profiles where id = auth.uid();
  perform public.notify_admins('⏱ हजेरी दुरुस्ती: ' || who,
    to_char(p_date, 'DD Mon') || coalesce(' · In ' || to_char(tin, 'HH12:MI AM'), '') || coalesce(' · Out ' || to_char(tout, 'HH12:MI AM'), '') || ' · कारण: ' || trim(p_reason), '#attendance');
  return nid;
end $$;
revoke all on function public.att_fix_request(date, text, text, text) from public, anon;
grant execute on function public.att_fix_request(date, text, text, text) to authenticated;

create or replace function public.att_fix_decide(p_id bigint, p_ok boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare f public.attendance_fixes; r public.attendance; nin timestamptz; nout timestamptz; loc text;
begin
  select * into f from public.attendance_fixes where id = p_id for update;
  if f.id is null then raise exception 'Request not found'; end if;
  if f.status <> 'pending' then raise exception 'This request is already decided'; end if;
  if not p_ok and f.user_id = auth.uid() then   -- the employee can cancel their own request
    update public.attendance_fixes set status = 'cancelled', decided_by = auth.uid(), decided_at = now() where id = p_id; return;
  end if;
  if not public.is_admin() then raise exception 'Only Admin can approve'; end if;
  if f.user_id = auth.uid() and p_ok then raise exception 'स्वतःची विनंती दुसऱ्या Admin ने मंजूर करायची'; end if;
  if not p_ok then
    if coalesce(trim(p_note), '') = '' then raise exception 'नाकारण्याचं कारण लिहा'; end if;
    update public.attendance_fixes set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decide_note = trim(p_note) where id = p_id;
    perform public.notify(f.user_id, '⏱ हजेरी दुरुस्ती नाकारली', to_char(f.att_date, 'DD Mon') || ' · कारण: ' || trim(p_note), '#attendance');
    return;
  end if;
  select * into r from public.attendance where user_id = f.user_id and att_date = f.att_date;
  nin := case when f.req_in is not null then (f.att_date + f.req_in) at time zone 'Asia/Kolkata' else r.check_in end;
  nout := case when f.req_out is not null then (f.att_date + f.req_out) at time zone 'Asia/Kolkata' else r.check_out end;
  if nin is null then raise exception 'In ची वेळ नाही'; end if;
  if nout is not null and nout <= nin then raise exception 'Out ची वेळ In नंतरची हवी'; end if;
  perform set_config('so.att_fix', '1', true);   -- no "हजर / Out" notification for a correction
  if r.id is null then
    select work_location into loc from public.profiles where id = f.user_id;
    insert into public.attendance (user_id, att_date, check_in, check_out, status, work_mode, place_name, note, marked_by, fixed_by, fixed_at)
      values (f.user_id, f.att_date, nin, nout, 'present', 'office', loc, 'Missed punch (मंजूर)', auth.uid(), auth.uid(), now());
  else
    update public.attendance set check_in = nin, check_out = nout,
           status = case when status in ('present','half_day') then status else 'present' end,
           fixed_by = auth.uid(), fixed_at = now()
     where id = r.id;
  end if;
  perform set_config('so.att_fix', '', true);
  update public.attendance_fixes set status = 'approved', decided_by = auth.uid(), decided_at = now(), decide_note = nullif(trim(p_note), '') where id = p_id;
  perform public.notify(f.user_id, '⏱ हजेरी दुरुस्ती मंजूर ✔',
    to_char(f.att_date, 'DD Mon') || ' · In ' || to_char(nin at time zone 'Asia/Kolkata', 'HH12:MI AM') || coalesce(' · Out ' || to_char(nout at time zone 'Asia/Kolkata', 'HH12:MI AM'), ''), '#attendance');
end $$;
revoke all on function public.att_fix_decide(bigint, boolean, text) from public, anon;
grant execute on function public.att_fix_decide(bigint, boolean, text) to authenticated;

-- skip the live "हजर / Out" notification while an approved correction is written
create or replace function public.att_notify_admin() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text := (select coalesce(full_name, email) from public.profiles where id = new.user_id);
        nl date := (select no_late_from from public.profiles where id = new.user_id);
        t text := to_char(now() at time zone 'Asia/Kolkata', 'HH12:MI AM');
        st text;
begin
  if coalesce(current_setting('so.att_fix', true), '') = '1' then return new; end if;
  if new.check_in is not null and (tg_op = 'INSERT' or old.check_in is null) then
    perform public.notify_admins_except_me('✅ ' || who || ' हजर · ' || t ||
        case when (new.check_in at time zone 'Asia/Kolkata')::time >= time '10:15:00'
              and not (nl is not null and new.att_date >= nl) then ' (उशिरा)' else '' end,
      public.att_place_text(new.work_mode, new.place_name) || coalesce(' · ' || nullif(replace(new.purpose, E'\n', ', '), ''), '') || ' · फोटो आणि location सह', '#attendance');
  end if;
  if tg_op = 'UPDATE' and new.check_out is not null and old.check_out is null then
    st := public.att_recent_status_text(new.user_id, new.att_date);
    perform public.notify_admins_except_me('🏁 ' || who || ' Out · ' || t, coalesce('कामं: ' || st, 'फोटो आणि location सह'), '#attendance');
  end if;
  return new;
end $$;
-- Builder work (E-Registration, CRM for other builders): builders, projects, registrations start to end, and expenses.
-- Visible to the active team only. Admin adds builders and projects; the team adds and updates registrations and expenses.
-- No customer PAN / Aadhaar numbers are stored. Nothing is deleted (cancel instead).
create table if not exists public.builders (
  id bigserial primary key,
  name text not null check (length(trim(name)) between 1 and 120),
  contact_person text, phone text, email text,
  services text[] not null default array['E-Registration']::text[],
  notes text,
  active boolean not null default true,
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);
create unique index if not exists builders_name on public.builders (lower(trim(name)));

create table if not exists public.builder_projects (
  id bigserial primary key,
  builder_id bigint not null references public.builders(id),
  name text not null check (length(trim(name)) between 1 and 120),
  location text, sro text,
  active boolean not null default true,
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.builder_regs (
  id bigserial primary key,
  project_id bigint not null references public.builder_projects(id),
  wing text, flat_no text not null check (length(trim(flat_no)) between 1 and 20),
  customer_name text not null check (length(trim(customer_name)) between 1 and 160),
  customer_mobile text, customer_email text,
  deal_type text not null default 'agreement' check (deal_type in ('agreement','supplementary','cancellation','other')),
  agreement_value numeric(14,2),
  stamp_duty numeric(12,2), stamp_paid boolean not null default false, stamp_paid_on date, stamp_ref text,
  reg_fee numeric(12,2), reg_fee_paid boolean not null default false,
  reg_date date, reg_time time, sro text,
  status text not null default 'lineup' check (status in ('lineup','docs_ready','registered','index2','delivered','on_hold','cancelled')),
  doc_no text, registered_on date,
  remarks text,
  created_by uuid not null default auth.uid() references public.profiles(id),
  updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists builder_regs_date on public.builder_regs (reg_date);
create index if not exists builder_regs_project on public.builder_regs (project_id);

create table if not exists public.builder_expenses (
  id bigserial primary key,
  builder_id bigint not null references public.builders(id),
  project_id bigint references public.builder_projects(id),
  reg_id bigint references public.builder_regs(id),
  exp_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  amount numeric(12,2) not null check (amount > 0),
  category text not null,
  note text,
  bill_path text,
  status text not null default 'active' check (status in ('active','cancelled')),
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);

create or replace function public.is_active_member() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active)
$$;

alter table public.builders enable row level security;
alter table public.builder_projects enable row level security;
alter table public.builder_regs enable row level security;
alter table public.builder_expenses enable row level security;

drop policy if exists b_sel on public.builders;          create policy b_sel on public.builders for select to authenticated using (public.is_active_member());
drop policy if exists b_ins on public.builders;          create policy b_ins on public.builders for insert to authenticated with check (public.is_admin());
drop policy if exists b_upd on public.builders;          create policy b_upd on public.builders for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists bp_sel on public.builder_projects; create policy bp_sel on public.builder_projects for select to authenticated using (public.is_active_member());
drop policy if exists bp_ins on public.builder_projects; create policy bp_ins on public.builder_projects for insert to authenticated with check (public.is_admin());
drop policy if exists bp_upd on public.builder_projects; create policy bp_upd on public.builder_projects for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists br_sel on public.builder_regs;     create policy br_sel on public.builder_regs for select to authenticated using (public.is_active_member());
drop policy if exists br_ins on public.builder_regs;     create policy br_ins on public.builder_regs for insert to authenticated with check (public.is_active_member() and created_by = auth.uid());
drop policy if exists br_upd on public.builder_regs;     create policy br_upd on public.builder_regs for update to authenticated using (public.is_active_member()) with check (public.is_active_member());
drop policy if exists be_sel on public.builder_expenses; create policy be_sel on public.builder_expenses for select to authenticated using (public.is_active_member());
drop policy if exists be_ins on public.builder_expenses; create policy be_ins on public.builder_expenses for insert to authenticated with check (public.is_active_member() and created_by = auth.uid());
drop policy if exists be_upd on public.builder_expenses; create policy be_upd on public.builder_expenses for update to authenticated using (public.is_admin() or created_by = auth.uid()) with check (public.is_admin() or created_by = auth.uid());
grant select, insert, update on public.builders, public.builder_projects, public.builder_regs, public.builder_expenses to authenticated;
grant usage on sequence public.builders_id_seq, public.builder_projects_id_seq, public.builder_regs_id_seq, public.builder_expenses_id_seq to authenticated;

-- keep who changed what, and never delete
create or replace function public.builder_regs_before() returns trigger language plpgsql as $$
begin
  new.updated_at := now(); new.updated_by := auth.uid();
  if tg_op = 'UPDATE' then new.created_by := old.created_by; new.created_at := old.created_at; end if;
  if new.status in ('registered','index2','delivered') and new.registered_on is null then new.registered_on := coalesce(new.reg_date, (now() at time zone 'Asia/Kolkata')::date); end if;
  if new.stamp_paid and new.stamp_paid_on is null then new.stamp_paid_on := (now() at time zone 'Asia/Kolkata')::date; end if;
  return new;
end $$;
drop trigger if exists trg_builder_regs_before on public.builder_regs;
create trigger trg_builder_regs_before before insert or update on public.builder_regs for each row execute function public.builder_regs_before();
create or replace function public.builder_exp_before() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and not public.is_admin() and (to_jsonb(new) - 'status') <> (to_jsonb(old) - 'status') then
    raise exception 'खर्च बदलता येत नाही, फक्त Cancel करता येतो'; end if;
  return new;
end $$;
drop trigger if exists trg_builder_exp_before on public.builder_expenses;
create trigger trg_builder_exp_before before update on public.builder_expenses for each row execute function public.builder_exp_before();

do $$ declare t text; begin
  foreach t in array array['builders','builder_projects','builder_regs','builder_expenses'] loop
    execute format('drop trigger if exists trg_no_delete_%1$s on public.%1$s', t);
    execute format('create trigger trg_no_delete_%1$s before delete on public.%1$s for each row execute function public.prevent_delete()', t);
    execute format('drop trigger if exists trg_audit_%1$s on public.%1$s', t);
    execute format('create trigger trg_audit_%1$s after insert or update on public.%1$s for each row execute function public.log_change()', t);
  end loop;
end $$;
alter table public.builder_projects add column if not exists mis_url text check (mis_url is null or mis_url like 'https://docs.google.com/%');

-- Jan 1 2027: partners — stamp duty rate per project, registration step dates
alter table public.builder_projects add column if not exists stamp_rate numeric(5,2) not null default 6 check (stamp_rate >= 0 and stamp_rate <= 20);
alter table public.builder_regs add column if not exists draft_on date, add column if not exists esbtr_paid_on date, add column if not exists esbtr_recd_on date, add column if not exists esbtr_photo text, add column if not exists regcopy_on date, add column if not exists handover_on date;
-- Builder registrations (applied live Jan 1 2027): step dates stamped by the server, steps in order,
-- who may set which step (project's responsible person / wing-wise, e-SBTR paid list), only admins change a set step,
-- and every new step notifies admins and the responsible person. The live function is builder_regs_steps().
alter table public.builder_projects add column if not exists reg_owner uuid references public.profiles(id),
  add column if not exists esbtr_users uuid[] not null default '{}',
  add column if not exists wing_owners jsonb not null default '{}'::jsonb;
alter table public.builder_regs add column if not exists sd_recd_on date, add column if not exists sd_shot text;
-- see the migration builder_reg_steps_sequence for the trigger body
-- Jan 1 2027: customer approval step, how a project's new registrations arrive
alter table public.builder_regs add column if not exists cust_ok_on date;
alter table public.builder_projects add column if not exists intake text not null default 'excel' check (intake in ('excel','form'));
-- Jan 1 2027: customer tracking links (track.html#token) and the public read function track_get(token); project address + cash note for the lineup message
-- (applied live as migrations customer_track_links and track_project_address)
-- Jan 1 2027: stuck-stage alert (pg_cron so-stuck-check daily 10:00 IST, stuck_check(), stage_seen), agreement download for the customer page (track_links.agr_file, track_file(token)), review link per project
alter table public.builder_projects add column if not exists review_url text check (review_url is null or review_url ~ '^https://');
-- Jan 1 2027: registration calendar postponements (lineup_moves); 26 January closed for lineups
