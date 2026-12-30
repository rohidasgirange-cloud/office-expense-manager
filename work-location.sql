-- =====================================================================
--  Second Opnion – working office per person (after no-attendance.sql)
--  Admin sets it on the Team page. Defaults asked for on 30 Dec:
--  Priya Thor → Karvenagar, everyone else → Bhugaon. Safe to run again.
-- =====================================================================
alter table public.profiles add column if not exists work_location text default 'Bhugaon office / भुगाव';
update public.profiles set work_location = 'Bhugaon office / भुगाव' where work_location is null;
update public.profiles set work_location = 'Karvenagar office / कर्वेनगर' where lower(email) = 'thorpriya221@gmail.com';

-- an employee can change their own working office (only to one of the two offices)
create or replace function public.set_my_work_location(p_location text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_location not in ('Karvenagar office / कर्वेनगर', 'Bhugaon office / भुगाव') then raise exception 'Choose Karvenagar or Bhugaon'; end if;
  update public.profiles set work_location = p_location where id = auth.uid();
end $$;
revoke all on function public.set_my_work_location(text) from public, anon;
grant execute on function public.set_my_work_location(text) to authenticated;
