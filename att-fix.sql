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
