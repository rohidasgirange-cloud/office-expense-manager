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
      coalesce(trim(new.full_name),'') <> '' and new.dob is not null and new.mobile <> '' and new.alt_mobile is not null and new.email is not null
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
