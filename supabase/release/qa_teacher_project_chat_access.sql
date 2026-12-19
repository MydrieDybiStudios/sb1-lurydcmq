-- Assigned teachers participate in project chat only, from the start of their assignment.
alter table edu.contest_support add column teacher_chat_since timestamptz;
update edu.contest_support set teacher_chat_since=clock_timestamp() where teacher is not null;

create function edu.stamp_teacher_chat_assignment() returns trigger language plpgsql
set search_path=pg_catalog as $fn$
begin
 if new.teacher is null then new.teacher_chat_since:=null;
 elsif tg_op='INSERT' then new.teacher_chat_since:=clock_timestamp();
 elsif new.teacher is distinct from old.teacher then new.teacher_chat_since:=clock_timestamp();
 else new.teacher_chat_since:=old.teacher_chat_since; end if;
 return new;
end $fn$;
revoke all on function edu.stamp_teacher_chat_assignment() from public,anon,authenticated;
create trigger stamp_teacher_chat_assignment before insert or update on edu.contest_support for each row execute function edu.stamp_teacher_chat_assignment();

create function public.edu_teacher_chat_since(pid uuid) returns timestamptz
language sql stable security definer set search_path=pg_catalog as $fn$
 select min(z.teacher_chat_since)
 from edu.contest_support z join edu.contest_entries e on e.id=z.entry
 join edu.contest_seasons s on s.id=e.season
 join public.projects p on p.id=e.project and p.owner_id=e.owner_id
 where e.project=$1 and z.teacher=auth.uid() and edu.allowed(auth.uid())
  and e.state in ('submitted','revision','scored') and s.published_at is null
$fn$;
revoke all on function public.edu_teacher_chat_since(uuid) from public,anon,authenticated;
grant execute on function public.edu_teacher_chat_since(uuid) to authenticated;

create function public.edu_teacher_project_chats() returns table(project_id uuid,title text,roster jsonb)
language sql stable security definer set search_path=pg_catalog as $fn$
 select p.id,p.title,
  coalesce((select jsonb_object_agg(f.id,coalesce(nullif(trim(concat_ws(' ',f.first_name,f.last_name)),''),'Участник'))
   from public.profiles f
   where f.id=auth.uid() or f.id=p.owner_id or exists(select 1 from public.project_members m where m.project_id=p.id and m.user_id=f.id)),'{}'::jsonb)
 from public.projects p
 join (select distinct e.project from edu.contest_support z join edu.contest_entries e on e.id=z.entry where z.teacher=auth.uid()) allowed on allowed.project=p.id
 where public.edu_teacher_chat_since(p.id) is not null
 order by p.title,p.id
 limit 100
$fn$;
revoke all on function public.edu_teacher_project_chats() from public,anon,authenticated;
grant execute on function public.edu_teacher_project_chats() to authenticated;

-- Existing project members keep their usual policies. Assignment grants chat access, not project or file access.
alter policy edu_private_project on public.project_comments
 using (public.edu_project_access(project_id) or created_at >= public.edu_teacher_chat_since(project_id))
 with check (public.edu_project_access(project_id) or (created_at >= public.edu_teacher_chat_since(project_id) and created_at <= statement_timestamp()+interval '5 minutes'));
create policy edu_assigned_teacher_read_chat on public.project_comments for select to authenticated
 using (created_at >= public.edu_teacher_chat_since(project_id));
create policy edu_assigned_teacher_write_chat on public.project_comments for insert to authenticated
 with check (user_id=auth.uid() and created_at >= public.edu_teacher_chat_since(project_id));
