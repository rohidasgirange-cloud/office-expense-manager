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
