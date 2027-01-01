-- Builder work (E-Registration, CRM for other builders): builders, projects, registrations start to end, and expenses.
-- Visible to the active team only. Admin adds builders and projects; the team adds and updates registrations and expenses.
-- No customer PAN / Aadhaar numbers are stored. Nothing is deleted (cancel instead).
create table if not exists public.builders (
  id bigserial primary key,
  name text not null check (length(trim(name)) between 1 and 120),
  contact_person text, phone text, email text,
  services text[] not null default array['E-Registration']::text[],
  notes text,
  active boolean not null default true,
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);
create unique index if not exists builders_name on public.builders (lower(trim(name)));

create table if not exists public.builder_projects (
  id bigserial primary key,
  builder_id bigint not null references public.builders(id),
  name text not null check (length(trim(name)) between 1 and 120),
  location text, sro text,
  active boolean not null default true,
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.builder_regs (
  id bigserial primary key,
  project_id bigint not null references public.builder_projects(id),
  wing text, flat_no text not null check (length(trim(flat_no)) between 1 and 20),
  customer_name text not null check (length(trim(customer_name)) between 1 and 160),
  customer_mobile text, customer_email text,
  deal_type text not null default 'agreement' check (deal_type in ('agreement','supplementary','cancellation','other')),
  agreement_value numeric(14,2),
  stamp_duty numeric(12,2), stamp_paid boolean not null default false, stamp_paid_on date, stamp_ref text,
  reg_fee numeric(12,2), reg_fee_paid boolean not null default false,
  reg_date date, reg_time time, sro text,
  status text not null default 'lineup' check (status in ('lineup','docs_ready','registered','index2','delivered','on_hold','cancelled')),
  doc_no text, registered_on date,
  remarks text,
  created_by uuid not null default auth.uid() references public.profiles(id),
  updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists builder_regs_date on public.builder_regs (reg_date);
create index if not exists builder_regs_project on public.builder_regs (project_id);

create table if not exists public.builder_expenses (
  id bigserial primary key,
  builder_id bigint not null references public.builders(id),
  project_id bigint references public.builder_projects(id),
  reg_id bigint references public.builder_regs(id),
  exp_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  amount numeric(12,2) not null check (amount > 0),
  category text not null,
  note text,
  bill_path text,
  status text not null default 'active' check (status in ('active','cancelled')),
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);

create or replace function public.is_active_member() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active)
$$;

alter table public.builders enable row level security;
alter table public.builder_projects enable row level security;
alter table public.builder_regs enable row level security;
alter table public.builder_expenses enable row level security;

drop policy if exists b_sel on public.builders;          create policy b_sel on public.builders for select to authenticated using (public.is_active_member());
drop policy if exists b_ins on public.builders;          create policy b_ins on public.builders for insert to authenticated with check (public.is_admin());
drop policy if exists b_upd on public.builders;          create policy b_upd on public.builders for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists bp_sel on public.builder_projects; create policy bp_sel on public.builder_projects for select to authenticated using (public.is_active_member());
drop policy if exists bp_ins on public.builder_projects; create policy bp_ins on public.builder_projects for insert to authenticated with check (public.is_admin());
drop policy if exists bp_upd on public.builder_projects; create policy bp_upd on public.builder_projects for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists br_sel on public.builder_regs;     create policy br_sel on public.builder_regs for select to authenticated using (public.is_active_member());
drop policy if exists br_ins on public.builder_regs;     create policy br_ins on public.builder_regs for insert to authenticated with check (public.is_active_member() and created_by = auth.uid());
drop policy if exists br_upd on public.builder_regs;     create policy br_upd on public.builder_regs for update to authenticated using (public.is_active_member()) with check (public.is_active_member());
drop policy if exists be_sel on public.builder_expenses; create policy be_sel on public.builder_expenses for select to authenticated using (public.is_active_member());
drop policy if exists be_ins on public.builder_expenses; create policy be_ins on public.builder_expenses for insert to authenticated with check (public.is_active_member() and created_by = auth.uid());
drop policy if exists be_upd on public.builder_expenses; create policy be_upd on public.builder_expenses for update to authenticated using (public.is_admin() or created_by = auth.uid()) with check (public.is_admin() or created_by = auth.uid());
grant select, insert, update on public.builders, public.builder_projects, public.builder_regs, public.builder_expenses to authenticated;
grant usage on sequence public.builders_id_seq, public.builder_projects_id_seq, public.builder_regs_id_seq, public.builder_expenses_id_seq to authenticated;

-- keep who changed what, and never delete
create or replace function public.builder_regs_before() returns trigger language plpgsql as $$
begin
  new.updated_at := now(); new.updated_by := auth.uid();
  if tg_op = 'UPDATE' then new.created_by := old.created_by; new.created_at := old.created_at; end if;
  if new.status in ('registered','index2','delivered') and new.registered_on is null then new.registered_on := coalesce(new.reg_date, (now() at time zone 'Asia/Kolkata')::date); end if;
  if new.stamp_paid and new.stamp_paid_on is null then new.stamp_paid_on := (now() at time zone 'Asia/Kolkata')::date; end if;
  return new;
end $$;
drop trigger if exists trg_builder_regs_before on public.builder_regs;
create trigger trg_builder_regs_before before insert or update on public.builder_regs for each row execute function public.builder_regs_before();
create or replace function public.builder_exp_before() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and not public.is_admin() and (to_jsonb(new) - 'status') <> (to_jsonb(old) - 'status') then
    raise exception 'खर्च बदलता येत नाही, फक्त Cancel करता येतो'; end if;
  return new;
end $$;
drop trigger if exists trg_builder_exp_before on public.builder_expenses;
create trigger trg_builder_exp_before before update on public.builder_expenses for each row execute function public.builder_exp_before();

do $$ declare t text; begin
  foreach t in array array['builders','builder_projects','builder_regs','builder_expenses'] loop
    execute format('drop trigger if exists trg_no_delete_%1$s on public.%1$s', t);
    execute format('create trigger trg_no_delete_%1$s before delete on public.%1$s for each row execute function public.prevent_delete()', t);
    execute format('drop trigger if exists trg_audit_%1$s on public.%1$s', t);
    execute format('create trigger trg_audit_%1$s after insert or update on public.%1$s for each row execute function public.log_change()', t);
  end loop;
end $$;
