-- =====================================================================
--  Second Opinion – Office Expense Manager
--  Supabase schema  (Supabase → SQL Editor → New query → paste → Run)
--  Safe to run once on a fresh project.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. PROFILES  (one row per login user)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id),
  full_name   text not null default '',
  email       text,
  role        text not null default 'member' check (role in ('admin','member')),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- helper: is the current user an active admin?
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role = 'admin' and active);
$$;

-- helper: is the current user active?
create or replace function public.is_active_user() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active);
$$;

-- auto-create a profile when a user is added in Authentication → Users
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id,
          coalesce(nullif(new.raw_user_meta_data->>'full_name',''), split_part(new.email,'@',1)),
          new.email)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 2. INCOMES  (money received after agreement — Admin only)
-- ---------------------------------------------------------------------
create table if not exists public.incomes (
  id               bigint generated always as identity primary key,
  entry_date       date not null default current_date,
  client_name      text not null,
  project          text,
  flat_no          text,
  deal_type        text not null check (deal_type in ('agreement_to_sale','supplementary_deed','other')),
  total_amount     numeric(12,2) not null check (total_amount > 0),
  office_share     numeric(12,2) not null check (office_share >= 0),
  builder_share    numeric(12,2) generated always as (total_amount - office_share) stored,
  builder_paid     boolean not null default false,
  builder_paid_on  date,
  builder_paid_ref text,
  notes            text,
  is_cancelled     boolean not null default false,
  cancel_reason    text,
  created_by       uuid references public.profiles(id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint office_not_more_than_total check (office_share <= total_amount)
);

-- Office share rules.  To change the rates later, edit the two numbers below
-- (and the same numbers in js/config.js) and run this function again.
create or replace function public.income_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT'
     or new.deal_type    is distinct from old.deal_type
     or new.total_amount is distinct from old.total_amount then
    if new.deal_type = 'agreement_to_sale' then
      new.office_share := 11400;
    elsif new.deal_type = 'supplementary_deed' then
      new.office_share := 10300;
    end if;
  end if;

  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now();
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;

  if new.builder_paid then
    new.builder_paid_on := coalesce(new.builder_paid_on, current_date);
  else
    new.builder_paid_on := null;
    new.builder_paid_ref := null;
  end if;

  if new.is_cancelled and coalesce(trim(new.cancel_reason),'') = '' then
    raise exception 'Cancel reason is required';
  end if;

  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_income_before on public.incomes;
create trigger trg_income_before
  before insert or update on public.incomes
  for each row execute function public.income_before();

-- ---------------------------------------------------------------------
-- 3. EXPENSES  (entered by any team member, approved by Admin)
-- ---------------------------------------------------------------------
create table if not exists public.expenses (
  id             bigint generated always as identity primary key,
  expense_date   date not null,
  category       text not null,
  description    text not null,
  amount         numeric(12,2) not null check (amount > 0),
  bill_path      text,
  bill_name      text,
  status         text not null default 'pending' check (status in ('pending','approved','rejected')),
  reject_reason  text,
  submitted_by   uuid references public.profiles(id),
  reviewed_by    uuid references public.profiles(id),
  reviewed_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint reject_needs_reason check (status <> 'rejected' or coalesce(trim(reject_reason),'') <> '')
);

create or replace function public.expense_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.submitted_by  := coalesce(auth.uid(), new.submitted_by);
    new.status        := 'pending';
    new.reject_reason := null;
    new.reviewed_by   := null;
    new.reviewed_at   := null;
    new.created_at    := now();
  else
    new.submitted_by := old.submitted_by;
    new.created_at   := old.created_at;
    if new.status is distinct from old.status then
      new.reviewed_by := auth.uid();
      new.reviewed_at := now();
      if new.status = 'approved' then new.reject_reason := null; end if;
      if new.status = 'pending'  then
        new.reject_reason := null; new.reviewed_by := null; new.reviewed_at := null;
      end if;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_expense_before on public.expenses;
create trigger trg_expense_before
  before insert or update on public.expenses
  for each row execute function public.expense_before();

create index if not exists expenses_status_idx on public.expenses(status);
create index if not exists expenses_user_idx   on public.expenses(submitted_by);
create index if not exists expenses_date_idx   on public.expenses(expense_date);
create index if not exists incomes_date_idx    on public.incomes(entry_date);

-- ---------------------------------------------------------------------
-- 4. AUDIT LOG  (every insert / update is recorded, forever)
-- ---------------------------------------------------------------------
create table if not exists public.audit_log (
  id          bigint generated always as identity primary key,
  table_name  text not null,
  record_id   text,
  action      text not null,
  changed_by  uuid,
  changed_at  timestamptz not null default now(),
  old_data    jsonb,
  new_data    jsonb
);

create or replace function public.log_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_log (table_name, record_id, action, changed_by, old_data, new_data)
  values (tg_table_name,
          coalesce((to_jsonb(new)->>'id'), (to_jsonb(old)->>'id')),
          tg_op,
          auth.uid(),
          case when tg_op = 'INSERT' then null else to_jsonb(old) end,
          case when tg_op = 'DELETE' then null else to_jsonb(new) end);
  return coalesce(new, old);
end $$;

drop trigger if exists trg_audit_incomes  on public.incomes;
drop trigger if exists trg_audit_expenses on public.expenses;
drop trigger if exists trg_audit_profiles on public.profiles;
create trigger trg_audit_incomes  after insert or update on public.incomes  for each row execute function public.log_change();
create trigger trg_audit_expenses after insert or update on public.expenses for each row execute function public.log_change();
create trigger trg_audit_profiles after insert or update on public.profiles for each row execute function public.log_change();

-- ---------------------------------------------------------------------
-- 5. NO PERMANENT DELETE  (blocks delete even from the dashboard / API)
-- ---------------------------------------------------------------------
create or replace function public.prevent_delete() returns trigger
language plpgsql as $$
begin
  raise exception 'Records in % cannot be deleted. Use Cancel / Reject instead.', tg_table_name;
end $$;

create or replace function public.prevent_update() returns trigger
language plpgsql as $$
begin
  raise exception 'Audit log is read-only.';
end $$;

drop trigger if exists trg_no_delete_incomes  on public.incomes;
drop trigger if exists trg_no_delete_expenses on public.expenses;
drop trigger if exists trg_no_delete_profiles on public.profiles;
drop trigger if exists trg_no_delete_audit    on public.audit_log;
drop trigger if exists trg_no_update_audit    on public.audit_log;
create trigger trg_no_delete_incomes  before delete on public.incomes   for each row execute function public.prevent_delete();
create trigger trg_no_delete_expenses before delete on public.expenses  for each row execute function public.prevent_delete();
create trigger trg_no_delete_profiles before delete on public.profiles  for each row execute function public.prevent_delete();
create trigger trg_no_delete_audit    before delete on public.audit_log for each row execute function public.prevent_delete();
create trigger trg_no_update_audit    before update on public.audit_log for each row execute function public.prevent_update();

-- ---------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
alter table public.profiles  enable row level security;
alter table public.incomes   enable row level security;
alter table public.expenses  enable row level security;
alter table public.audit_log enable row level security;

-- profiles: everyone logged in can see names; only admin edits
drop policy if exists profiles_select on public.profiles;
drop policy if exists profiles_update on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using (true);
create policy profiles_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- incomes: admin only
drop policy if exists incomes_select on public.incomes;
drop policy if exists incomes_insert on public.incomes;
drop policy if exists incomes_update on public.incomes;
create policy incomes_select on public.incomes for select to authenticated using (public.is_admin());
create policy incomes_insert on public.incomes for insert to authenticated with check (public.is_admin());
create policy incomes_update on public.incomes for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- expenses: member sees & adds own; admin sees all and approves
drop policy if exists expenses_select on public.expenses;
drop policy if exists expenses_insert on public.expenses;
drop policy if exists expenses_update on public.expenses;
create policy expenses_select on public.expenses for select to authenticated
  using (public.is_admin() or submitted_by = auth.uid());
create policy expenses_insert on public.expenses for insert to authenticated
  with check (public.is_active_user() and submitted_by = auth.uid());
create policy expenses_update on public.expenses for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- audit log: admin can read
drop policy if exists audit_select on public.audit_log;
create policy audit_select on public.audit_log for select to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------
-- 7. BILL STORAGE  (private bucket "bills", max 10 MB, image / PDF)
--    Files go in  bills/<user-id>/<file>.  No update / delete policy,
--    so an uploaded bill can never be replaced or removed from the app.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bills', 'bills', false, 10485760,
        array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;

drop policy if exists "bills_insert_own_folder" on storage.objects;
drop policy if exists "bills_read_own_or_admin" on storage.objects;
create policy "bills_insert_own_folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'bills' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "bills_read_own_or_admin" on storage.objects for select to authenticated
  using (bucket_id = 'bills'
         and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- =====================================================================
--  AFTER creating your own login in Authentication → Users, make yourself
--  Admin by running (change the email):
--
--    update public.profiles set role = 'admin', full_name = 'Your Name'
--    where email = 'you@example.com';
-- =====================================================================
