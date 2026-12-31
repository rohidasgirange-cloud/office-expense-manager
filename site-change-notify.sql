-- Site change: only the owner's "साईट बदल" notification goes out (trg_att_move_site_change).
-- The old "🚶 निघाले" notification to all admins is switched off. "📍 पोचले" stays.
create or replace function public.move_notify_admin() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text := (select coalesce(full_name, email) from public.profiles where id = new.user_id);
        t text := to_char(now() at time zone 'Asia/Kolkata', 'HH12:MI AM');
begin
  if new.kind = 'reach' then
    perform public.notify_admins_except_me('📍 ' || who || ' पोचले: ' || public.att_place_text(new.place_mode, new.place_name) || ' · ' || t,
      'कामं: ' || replace(coalesce(new.purpose, ''), E'\n', ', ') || ' · फोटो आणि location सह', '#attendance');
  end if;
  return new;
end $$;
