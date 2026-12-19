-- Афиша: запись и отмена только от имени вошедшего пользователя.
-- Не меняет существующие записи, RLS или доступ гостя.
create function edu.event_registration_action(p_event_id uuid, p_user_id uuid, p_register boolean)
returns void language plpgsql set search_path=pg_catalog as $$
declare
 actor uuid := auth.uid();
 item public.events%rowtype;
 participants bigint;
 ts timestamptz;
begin
 if actor is null or p_user_id is distinct from actor or not edu.allowed(actor) then
  raise exception using errcode='42501', message='event_registration_denied';
 end if;

 -- Одна очередь операций на мероприятие, в том числе на последнее место.
 select * into item from public.events where id=p_event_id for update;
 if not found then
  raise exception using errcode='P0001', message='event_not_found';
 end if;

 if p_register then
  if exists(select 1 from public.event_registrations where event_id=p_event_id and user_id=actor) then return; end if;
 else
  if not exists(select 1 from public.event_registrations where event_id=p_event_id and user_id=actor) then return; end if;
 end if;

 ts := clock_timestamp();
 if item.start_time is null or item.start_time<=ts
    or (p_register and (item.status is distinct from 'scheduled'
                        or (item.registration_deadline is not null and item.registration_deadline<=ts))) then
  raise exception using errcode='P0001', message='event_registration_closed';
 end if;

 if p_register then
  select count(*) into participants from public.event_registrations where event_id=p_event_id;
  if item.max_participants is not null and participants>=item.max_participants then
   raise exception using errcode='P0001', message='event_full';
  end if;
  insert into public.event_registrations(event_id,user_id) values(p_event_id,actor)
    on conflict(event_id,user_id) do nothing;
 else
  delete from public.event_registrations where event_id=p_event_id and user_id=actor;
 end if;

 update public.events set current_participants=(
   select count(*)::int from public.event_registrations where event_id=p_event_id
 ) where id=p_event_id;
end $$;

revoke all on function edu.event_registration_action(uuid,uuid,boolean) from public,anon,authenticated;

create function public.register_for_event(p_event_id uuid,p_user_id uuid)
returns void language sql security definer set search_path=pg_catalog as $$
 select edu.event_registration_action(p_event_id,p_user_id,true)
$$;
create function public.cancel_registration(p_event_id uuid,p_user_id uuid)
returns void language sql security definer set search_path=pg_catalog as $$
 select edu.event_registration_action(p_event_id,p_user_id,false)
$$;
revoke all on function public.register_for_event(uuid,uuid),public.cancel_registration(uuid,uuid) from public,anon,authenticated;
grant execute on function public.register_for_event(uuid,uuid),public.cancel_registration(uuid,uuid) to authenticated;
notify pgrst, 'reload schema';

