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
