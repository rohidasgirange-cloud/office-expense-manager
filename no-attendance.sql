-- =====================================================================
--  Second Opnion – "No attendance" per person (after profile-photo.sql)
--  For the owner and the HR head: never absent or late, left out of the
--  attendance counts and report, no attendance pay cut, no check-in needed.
--  Only Admin can set it (profiles_update is admin-only). Safe to run again.
-- =====================================================================
alter table public.profiles add column if not exists no_attendance boolean not null default false;
