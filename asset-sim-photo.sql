-- =====================================================================
--  Second Opnion – SIM card asset: photo optional (asked on 31 Dec)
--  Every other asset still needs a photo. Safe to run again.
-- =====================================================================
alter table public.company_assets alter column photo_path drop not null;
alter table public.company_assets drop constraint if exists company_assets_photo_needed;
alter table public.company_assets add constraint company_assets_photo_needed
  check (photo_path is not null or lower(coalesce(category, '')) like 'sim%');
