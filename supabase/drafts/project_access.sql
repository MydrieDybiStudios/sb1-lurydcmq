-- Staging only. Review every existing permissive policy before enabling these restrictive fences.
begin;
create function public.edu_project_access(pid uuid,owner_only boolean default false)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select edu.allowed(auth.uid()) and exists(select from public.projects p where p.id=pid and
 (p.owner_id=auth.uid() or (not owner_only and exists(select from public.project_members m where m.project_id=p.id and m.user_id=auth.uid()))))
$$;
revoke all on function public.edu_project_access(uuid,boolean) from public;
grant execute on function public.edu_project_access(uuid,boolean) to authenticated;
alter table public.project_members enable row level security;
create policy edu_team_read on public.project_members as restrictive for select to public using(public.edu_project_access(project_id));
create policy edu_team_write on public.project_members as restrictive for insert to public with check(public.edu_project_access(project_id,true) and user_id=auth.uid() and role='owner');
create policy edu_team_change on public.project_members as restrictive for update to public using(false);
create policy edu_team_remove on public.project_members as restrictive for delete to public using(role<>'owner' and public.edu_project_access(project_id) and (user_id=auth.uid() or public.edu_project_access(project_id,true)));
alter table public.profiles enable row level security;
create policy edu_profile_read on public.profiles as restrictive for select to public using(id=auth.uid());
create policy edu_profile_change on public.profiles as restrictive for update to public using(id=auth.uid()) with check(id=auth.uid());
create policy edu_profile_create on public.profiles as restrictive for insert to public with check(id=auth.uid());
create function public.edu_roster(pid uuid) returns table(id uuid,first_name text,last_name text) language sql stable security definer set search_path=pg_catalog as $$
 select p.id,p.first_name::text,p.last_name::text from public.profiles p join public.project_members m on p.id=m.user_id where m.project_id=pid and public.edu_project_access(pid)
$$;
revoke all on function public.edu_roster(uuid) from public,anon;
grant execute on function public.edu_roster(uuid) to authenticated;
revoke insert,update on public.profiles from authenticated,anon,public;
grant insert(id,first_name,last_name,class_num,class_range,updated_at,avatar_url) on public.profiles to authenticated;
grant update(first_name,last_name,class_num,class_range,direction,updated_at) on public.profiles to authenticated;
do $$ declare t text;begin
 foreach t in array array['project_tasks','project_comments','project_files'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('create policy edu_private_project on public.%I as restrictive for all to public using(public.edu_project_access(project_id)) with check(public.edu_project_access(project_id))',t);
 end loop;
end $$;
create policy edu_comments_author on public.project_comments as restrictive for insert to public with check(user_id=auth.uid());
create policy edu_comments_edit on public.project_comments as restrictive for update to public using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy edu_comments_remove on public.project_comments as restrictive for delete to public using(user_id=auth.uid() or public.edu_project_access(project_id,true));
create function edu.task_notification() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 if new.assigned_to is not null and (tg_op='INSERT' or old.assigned_to is distinct from new.assigned_to) then
 if not exists(select from public.project_members where project_id=new.project_id and user_id=new.assigned_to) then raise exception 'not in team';end if;
 insert into edu.notes(uid,title,link) values(new.assigned_to,concat(edu.actor_label(auth.uid()),' · Назначена задача «',to_jsonb(new)->>'title','» · ',(select title from public.projects where id=new.project_id)),'/projects/'||new.project_id||'?tab=tasks'||coalesce('&task='||(to_jsonb(new)->>'id'),''));
 end if;
 return new;
end $$;
create trigger edu_assign after insert or update of assigned_to on public.project_tasks for each row execute function edu.task_notification();
create function edu.project_note() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 insert into edu.notes(uid,title,link)
 select m.user_id,concat(edu.actor_label(new.user_id),' · Сообщение в проекте «',(select title from public.projects where id=new.project_id),'»'),'/projects/'||new.project_id||'?tab=discussion'
 from public.project_members m left join edu.people p on p.uid=m.user_id where m.project_id=new.project_id
 and m.user_id<>new.user_id and coalesce(p.alerts,true) and not exists(select from edu.blocks b where b.uid=m.user_id and b.target=new.user_id)
 order by m.user_id;
 return new;
end $$;
create trigger edu_comment after insert on public.project_comments for each row execute function edu.project_note();
commit;
