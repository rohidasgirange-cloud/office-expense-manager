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
