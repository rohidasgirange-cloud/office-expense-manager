-- =====================================================================
--  Second Opnion – address on attendance (after work-location.sql)
--  The Google-style address printed on the attendance photo is also saved,
--  so it comes in the Excel report and the Sheet backup. Safe to run again.
-- =====================================================================
alter table public.attendance add column if not exists in_address text;
alter table public.attendance add column if not exists out_address text;
alter table public.attendance_moves add column if not exists address text;

-- called by the app right after check in / out / leave / reach, for the person's own latest entry today
create or replace function public.att_set_address(p_kind text, p_address text) returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Kolkata')::date; a text := left(nullif(trim(coalesce(p_address, '')), ''), 300);
begin
  if a is null then return; end if;
  if p_kind = 'in' then
    update public.attendance set in_address = a where user_id = auth.uid() and att_date = d;
  elsif p_kind = 'out' then
    update public.attendance set out_address = a where user_id = auth.uid() and att_date = d;
  elsif p_kind in ('leave', 'reach') then
    update public.attendance_moves set address = a
     where id = (select id from public.attendance_moves where user_id = auth.uid() and att_date = d and kind = p_kind order by at desc, id desc limit 1);
  end if;
end $$;
revoke all on function public.att_set_address(text, text) from public, anon;
grant execute on function public.att_set_address(text, text) to authenticated;
