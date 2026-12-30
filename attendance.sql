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
