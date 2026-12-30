-- =====================================================================
--  Second Opnion – ATTENDANCE / हजेरी  (add-on to schema.sql)
--  Supabase → SQL Editor → New query → paste this whole file → Run.
--  Run it ONCE, after schema.sql. Safe to run again.
-- =====================================================================

create table if not exists public.attendance (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles(id),
  att_date    date not null,
  check_in    timestamptz,
  check_out   timestamptz,
  in_lat      double precision,
  in_lng      double precision,
  out_lat     double precision,
  out_lng     double precision,
  status      text not null default 'present'
              check (status in ('present','half_day','paid_leave','unpaid_leave','absent','holiday')),
  note        text,
  marked_by   uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, att_date)
);
create index if not exists attendance_date_idx on public.attendance(att_date);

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

-- Check-in / check-out use the SERVER clock (India time), so nobody can
-- change the time on their phone to fake it.
create or replace function public.att_check_in(p_lat double precision default null, p_lng double precision default null)
returns public.attendance
language plpgsql security definer set search_path = public as $$
declare
  d date := (now() at time zone 'Asia/Kolkata')::date;
  r public.attendance;
begin
  if not public.is_active_user() then raise exception 'Your account is inactive'; end if;
  insert into public.attendance (user_id, att_date, check_in, in_lat, in_lng, status, marked_by)
  values (auth.uid(), d, now(), p_lat, p_lng, 'present', auth.uid())
  on conflict (user_id, att_date) do update
    set check_in = coalesce(attendance.check_in, excluded.check_in),
        in_lat   = coalesce(attendance.in_lat, excluded.in_lat),
        in_lng   = coalesce(attendance.in_lng, excluded.in_lng),
        status   = case when attendance.check_in is null then 'present' else attendance.status end
  returning * into r;
  return r;
end $$;

create or replace function public.att_check_out(p_lat double precision default null, p_lng double precision default null)
returns public.attendance
language plpgsql security definer set search_path = public as $$
declare
  d date := (now() at time zone 'Asia/Kolkata')::date;
  r public.attendance;
begin
  if not public.is_active_user() then raise exception 'Your account is inactive'; end if;
  update public.attendance
     set check_out = now(), out_lat = p_lat, out_lng = p_lng
   where user_id = auth.uid() and att_date = d and check_in is not null and check_out is null
  returning * into r;
  if r.id is null then raise exception 'Please check in first (or you have already checked out today)'; end if;
  return r;
end $$;

revoke all on function public.att_check_in(double precision, double precision)  from public, anon;
revoke all on function public.att_check_out(double precision, double precision) from public, anon;
grant execute on function public.att_check_in(double precision, double precision)  to authenticated;
grant execute on function public.att_check_out(double precision, double precision) to authenticated;

-- audit + no delete (same rules as expenses)
drop trigger if exists trg_audit_attendance on public.attendance;
create trigger trg_audit_attendance after insert or update on public.attendance
  for each row execute function public.log_change();
drop trigger if exists trg_no_delete_attendance on public.attendance;
create trigger trg_no_delete_attendance before delete on public.attendance
  for each row execute function public.prevent_delete();

-- security: member sees own rows and marks only through the two functions;
-- admin sees everyone and can correct / mark leave.
alter table public.attendance enable row level security;
drop policy if exists attendance_select on public.attendance;
drop policy if exists attendance_insert on public.attendance;
drop policy if exists attendance_update on public.attendance;
create policy attendance_select on public.attendance for select to authenticated
  using (public.is_admin() or user_id = auth.uid());
create policy attendance_insert on public.attendance for insert to authenticated
  with check (public.is_admin());
create policy attendance_update on public.attendance for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
