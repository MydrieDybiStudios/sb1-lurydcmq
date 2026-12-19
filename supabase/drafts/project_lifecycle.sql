begin;

create function public.edu_create_project(request_id uuid, project_title text, project_description text)
returns uuid
language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor uuid := auth.uid();
begin
  if not edu.allowed(actor) then raise exception 'unauthorized'; end if;
  if request_id is null or project_title is null or length(trim(project_title)) not between 1 and 160
     or length(coalesce(project_description,'')) > 4000 then
    raise exception 'invalid project';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(request_id::text, 0));
  insert into public.projects(id, owner_id, title, description)
    values(request_id, actor, trim(project_title), coalesce(project_description,''))
    on conflict (id) do nothing;
  if not exists (
    select from public.projects p where p.id=request_id and p.owner_id=actor
      and p.title=trim(project_title) and p.description=coalesce(project_description,'')
  ) then raise exception 'project conflict'; end if;
  insert into public.project_members(project_id, user_id, role)
    select p.id, actor, 'owner' from public.projects p
    where p.id=request_id and not exists (
      select from public.project_members m where m.project_id=p.id and m.user_id=actor
    );
  if not exists (select from public.project_members m where m.project_id=$1 and m.user_id=actor and m.role='owner')
    then raise exception 'owner membership'; end if;
  return request_id;
end $$;
revoke all on function public.edu_create_project(uuid,text,text) from public,anon;
grant execute on function public.edu_create_project(uuid,text,text) to authenticated;

create function public.edu_leave_project(project_id uuid)
returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
begin
  if not edu.allowed(auth.uid()) then raise exception 'unauthorized'; end if;
  perform 1 from public.projects where id=$1 and owner_id<>auth.uid() for update;
  if not found then return false; end if;
  delete from public.project_members m where m.project_id=$1 and m.user_id=auth.uid() and m.role<>'owner';
  return found;
end $$;
revoke all on function public.edu_leave_project(uuid) from public,anon;
grant execute on function public.edu_leave_project(uuid) to authenticated;
create function public.edu_team_role(pid uuid, participant uuid, desired text)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
  if not edu.allowed(auth.uid()) or desired is null or desired not in ('member','moderator') then raise exception 'denied'; end if;
  perform 1 from public.projects where id=pid and owner_id=auth.uid() and owner_id<>participant for update;
  if not found then raise exception 'owner'; end if;
  update public.project_members set role=desired where project_id=pid and user_id=participant and role in ('member','moderator');
  if not found then raise exception 'member'; end if;
  if desired='member' then
    update edu.requests set status='revoked' where kind='project' and scope=pid and sender=participant and status='pending';
  end if;
  return true;
end $$;
revoke all on function public.edu_team_role(uuid,uuid,text) from public,anon;
grant execute on function public.edu_team_role(uuid,uuid,text) to authenticated;
commit;
