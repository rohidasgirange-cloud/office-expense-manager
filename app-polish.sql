-- =====================================================================
--  Second Opnion – SO Team polish (Dec 30): names, income, company assets
--  (after team-today.sql). Safe to run more than once.
-- =====================================================================

-- 1) NAMES: show the person's real name (first + last), not the email.
--    The name typed in "माझी माहिती" becomes the app name; anyone can also set their own name.
create or replace function public.sync_name_from_details() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(new.full_name), '') <> '' then
    update public.profiles set full_name = trim(new.full_name) where id = new.user_id and full_name is distinct from trim(new.full_name);
  end if;
  return new;
end $$;
drop trigger if exists trg_sync_name_from_details on public.employee_profiles;
create trigger trg_sync_name_from_details after insert or update on public.employee_profiles
  for each row execute function public.sync_name_from_details();

create or replace function public.set_my_name(p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if length(trim(coalesce(p_name, ''))) < 3 then raise exception 'Write your first and last name'; end if;
  update public.profiles set full_name = trim(p_name) where id = auth.uid();
end $$;
revoke all on function public.set_my_name(text) from public, anon;
grant execute on function public.set_my_name(text) to authenticated;

-- names already filled in "माझी माहिती"
update public.profiles p set full_name = trim(e.full_name)
  from public.employee_profiles e
 where e.user_id = p.id and coalesce(trim(e.full_name), '') <> '' and p.full_name is distinct from trim(e.full_name);

-- 2) INCOME: kind of work for "Other", and how much of the builder share has been paid
alter table public.incomes add column if not exists work_type text;
alter table public.incomes add column if not exists builder_paid_amount numeric(12,2) not null default 0 check (builder_paid_amount >= 0);
-- old rows marked paid count as fully paid
update public.incomes set builder_paid_amount = total_amount - office_share where builder_paid and builder_paid_amount = 0;

create or replace function public.income_paid_amount() returns trigger
language plpgsql security definer set search_path = public as $$
declare share numeric := new.total_amount - new.office_share;
begin
  if new.deal_type = 'other' and coalesce(trim(new.work_type), '') = '' then raise exception 'Write the kind of work for "Other"'; end if;
  if tg_op = 'UPDATE' and new.builder_paid_amount = old.builder_paid_amount and new.builder_paid is distinct from old.builder_paid then
    -- the old "Mark paid / Undo paid" buttons
    new.builder_paid_amount := case when new.builder_paid then share else 0 end;
  end if;
  if new.builder_paid_amount > share then raise exception 'Paid to builder (%) is more than the builder share (%)', new.builder_paid_amount, share; end if;
  new.builder_paid := share > 0 and new.builder_paid_amount >= share;
  if new.builder_paid_amount > 0 then
    new.builder_paid_on := coalesce(new.builder_paid_on, current_date);
  else
    new.builder_paid_on := null; new.builder_paid_ref := null;
  end if;
  return new;
end $$;
-- runs after trg_income_before (triggers fire in name order)
drop trigger if exists trg_income_paid_amount on public.incomes;
create trigger trg_income_paid_amount before insert or update on public.incomes
  for each row execute function public.income_paid_amount();

-- 3) COMPANY ASSETS: details that depend on the product (company, model, mobile / SIM number, charger, device info, price)
alter table public.company_assets add column if not exists company_name text;
alter table public.company_assets add column if not exists model_no text;
alter table public.company_assets add column if not exists mobile_no text;
alter table public.company_assets add column if not exists device_info text;
alter table public.company_assets add column if not exists with_charger boolean;
alter table public.company_assets add column if not exists with_mouse boolean;
alter table public.company_assets add column if not exists price numeric(12,2) check (price is null or price >= 0);
