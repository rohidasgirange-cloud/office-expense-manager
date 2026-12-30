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
