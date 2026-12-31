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
