-- =====================================================================
--  Second Opnion – asset Return / Handover list (after the asset_handovers
--  table and asset_handover_start / asset_handover_decide, applied 31 Dec).
--  my_handovers(): the handovers I gave, I must accept, or (Admin) all,
--  with the asset's name, so an employee still sees "Returned ✔ accepted"
--  after the item has gone back to the company. Safe to run again.
-- =====================================================================
create or replace function public.my_handovers()
returns table (id bigint, asset_id bigint, asset_name text, category text, from_user uuid, to_user uuid, note text,
               status text, reply_note text, created_by uuid, created_at timestamptz, decided_by uuid, decided_at timestamptz)
language sql stable security definer set search_path = public as $$
  select h.id, h.asset_id, a.asset_name, a.category, h.from_user, h.to_user, h.note,
         h.status, h.reply_note, h.created_by, h.created_at, h.decided_by, h.decided_at
    from public.asset_handovers h join public.company_assets a on a.id = h.asset_id
   where auth.uid() is not null
     and (public.is_viewer() or h.from_user = auth.uid() or h.to_user = auth.uid() or h.created_by = auth.uid()
          or (h.to_user is null and public.is_admin()))
   order by h.created_at desc
   limit 300;
$$;
revoke all on function public.my_handovers() from public, anon;
grant execute on function public.my_handovers() to authenticated;
