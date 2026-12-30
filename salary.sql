-- =====================================================================
--  Second Opnion – SALARY / पगार (after full-schema.sql + stationery-assets.sql)
--  Admin sets each person's monthly salary and the late-mark rule.
--  At month end the app works out the salary from attendance; the Owner/Admin
--  decides the final amount, approves, then records the payment.
--  Each employee sees only their own salary and slips (approved / paid).
--  Safe to run more than once.
-- =====================================================================

-- one row of settings
create table if not exists public.salary_settings (
  id                 int primary key default 1 check (id = 1),
  day_basis          numeric not null default 30 check (day_basis > 0),      -- per-day pay = monthly salary / this
  late_free_marks    int not null default 0 check (late_free_marks >= 0),    -- late marks allowed in a month with no cut
  late_marks_per_cut int not null default 3 check (late_marks_per_cut > 0),  -- every N late marks after that ...
  late_cut_days      numeric not null default 0.5 check (late_cut_days >= 0),-- ... cut this many days of pay
  updated_at         timestamptz not null default now()
);
insert into public.salary_settings (id) values (1) on conflict (id) do nothing;

-- monthly salary of each person
create table if not exists public.employee_salary (
  user_id        uuid primary key references public.profiles(id),
  monthly_salary numeric(12,2) not null check (monthly_salary >= 0),
  updated_at     timestamptz not null default now()
);

-- one row per person per pay cycle: the working, the final amount and the payment
create table if not exists public.salary_slips (
  id               bigint generated always as identity primary key,
  user_id          uuid not null references public.profiles(id),
  cycle_from       date not null,
  cycle_to         date not null,
  monthly_salary   numeric(12,2) not null,
  working_days     numeric not null default 0,
  present_days     numeric not null default 0,
  half_days        numeric not null default 0,
  paid_leave       numeric not null default 0,
  unpaid_leave     numeric not null default 0,
  leave_pending    numeric not null default 0,   -- leave whose process is not complete: not paid yet
  absent_days      numeric not null default 0,
  no_entry_days    numeric not null default 0,
  late_marks       numeric not null default 0,
  late_cut_days    numeric not null default 0,
  cut_days         numeric not null default 0,   -- total days of pay cut
  per_day          numeric(12,2) not null default 0,
  computed_net     numeric(12,2) not null default 0,
  other_deduction  numeric(12,2) not null default 0,  -- PF, professional tax, advance etc.
  bonus            numeric(12,2) not null default 0,
  final_amount     numeric(12,2) not null check (final_amount >= 0),  -- decided by Owner/Admin
  note             text,
  status           text not null default 'draft' check (status in ('draft','approved','paid')),
  approved_by      uuid references public.profiles(id),
  approved_at      timestamptz,
  paid_on          date,
  paid_amount      numeric(12,2),
  pay_method       text check (pay_method in ('cash','online')),
  pay_ref          text,
  paid_by          uuid references public.profiles(id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (user_id, cycle_from),
  constraint slip_paid_details check (status <> 'paid' or (paid_on is not null and paid_amount is not null and pay_method is not null))
);
create index if not exists salary_slips_user_idx on public.salary_slips(user_id, cycle_from desc);

create or replace function public.salary_slip_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if old.status = 'paid' then raise exception 'This salary is already paid'; end if;
    new.user_id := old.user_id; new.cycle_from := old.cycle_from; new.created_at := old.created_at;
    if new.status = 'approved' and old.status = 'draft' then new.approved_by := auth.uid(); new.approved_at := now(); end if;
    if new.status = 'paid' then new.paid_by := auth.uid(); if old.status = 'draft' then new.approved_by := auth.uid(); new.approved_at := now(); end if; end if;
    if new.status = 'draft' then new.approved_by := null; new.approved_at := null; end if;
  else
    new.created_at := now();
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_salary_slip_before on public.salary_slips;
create trigger trg_salary_slip_before before insert or update on public.salary_slips
  for each row execute function public.salary_slip_before();

create or replace function public.salary_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare m text := to_char(new.cycle_from, 'DD Mon') || ' – ' || to_char(new.cycle_to, 'DD Mon YYYY');
begin
  if new.status = 'paid' and (tg_op = 'INSERT' or old.status is distinct from 'paid') then
    perform public.notify(new.user_id, 'पगार जमा 💰', m || ' · ₹' || new.paid_amount || '. पगार स्लिप ॲपमध्ये डाउनलोड करा.', '#salary');
  end if;
  return new;
end $$;
drop trigger if exists trg_salary_notify on public.salary_slips;
create trigger trg_salary_notify after insert or update on public.salary_slips
  for each row execute function public.salary_notify();

drop trigger if exists trg_audit_salary_slips on public.salary_slips;
create trigger trg_audit_salary_slips after insert or update on public.salary_slips
  for each row execute function public.log_change();
drop trigger if exists trg_no_delete_salary_slips on public.salary_slips;
create trigger trg_no_delete_salary_slips before delete on public.salary_slips
  for each row execute function public.prevent_delete();
drop trigger if exists trg_audit_employee_salary on public.employee_salary;
create trigger trg_audit_employee_salary after insert or update on public.employee_salary
  for each row execute function public.log_change();

-- ---------- who can see what: Admin everything, each person only their own ----------
alter table public.salary_settings enable row level security;
alter table public.employee_salary enable row level security;
alter table public.salary_slips enable row level security;

drop policy if exists sal_set_select on public.salary_settings;
drop policy if exists sal_set_admin on public.salary_settings;
create policy sal_set_select on public.salary_settings for select to authenticated using (true);
create policy sal_set_admin on public.salary_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists emp_sal_select on public.employee_salary;
drop policy if exists emp_sal_insert on public.employee_salary;
drop policy if exists emp_sal_update on public.employee_salary;
create policy emp_sal_select on public.employee_salary for select to authenticated using (public.is_admin() or user_id = auth.uid());
create policy emp_sal_insert on public.employee_salary for insert to authenticated with check (public.is_admin());
create policy emp_sal_update on public.employee_salary for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists slip_select on public.salary_slips;
drop policy if exists slip_insert on public.salary_slips;
drop policy if exists slip_update on public.salary_slips;
create policy slip_select on public.salary_slips for select to authenticated
  using (public.is_admin() or (user_id = auth.uid() and status in ('approved','paid')));
create policy slip_insert on public.salary_slips for insert to authenticated with check (public.is_admin());
create policy slip_update on public.salary_slips for update to authenticated using (public.is_admin()) with check (public.is_admin());
