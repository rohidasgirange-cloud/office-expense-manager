-- =====================================================================
--  Second Opnion – working location (Karvenagar / Bhugaon office) in "माझी माहिती"
--  (after no-attendance.sql). Private like the rest of the details. Safe to run again.
-- =====================================================================
alter table public.employee_profiles add column if not exists work_location text;
