-- Builder registrations (applied live Jan 1 2027): step dates stamped by the server, steps in order,
-- who may set which step (project's responsible person / wing-wise, e-SBTR paid list), only admins change a set step,
-- and every new step notifies admins and the responsible person. The live function is builder_regs_steps().
alter table public.builder_projects add column if not exists reg_owner uuid references public.profiles(id),
  add column if not exists esbtr_users uuid[] not null default '{}',
  add column if not exists wing_owners jsonb not null default '{}'::jsonb;
alter table public.builder_regs add column if not exists sd_recd_on date, add column if not exists sd_shot text;
-- see the migration builder_reg_steps_sequence for the trigger body
