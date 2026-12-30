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
      coalesce(trim(new.full_name),'') <> '' and new.dob is not null and new.mobile <> '' and new.alt_mobile is not null and new.email is not null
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
