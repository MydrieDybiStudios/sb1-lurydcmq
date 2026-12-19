create function public.edu_project_supervisor() returns boolean
language sql stable security definer set search_path=pg_catalog as $f$
 select coalesce(edu.allowed(auth.uid()) and (edu.is_mentor(auth.uid()) or public.edu_contest_role()->'teacher'='true'::jsonb),false)
$f$;
revoke all on function public.edu_project_supervisor() from public,anon,authenticated;
grant execute on function public.edu_project_supervisor() to authenticated;

create function edu.guard_supervisor_project_creation() returns trigger
language plpgsql security definer set search_path=pg_catalog as $f$
begin
 if auth.uid() is not null and new.owner_id=auth.uid() and public.edu_project_supervisor()
 then raise exception 'supervisor_cannot_create_project' using errcode='42501'; end if;
 return new;
end $f$;
revoke all on function edu.guard_supervisor_project_creation() from public,anon,authenticated;
create trigger guard_supervisor_project_creation before insert on public.projects
 for each row execute function edu.guard_supervisor_project_creation();

create table edu.project_mentor_requests(
 id uuid primary key default gen_random_uuid(),
 project uuid not null references public.projects(id) on delete cascade,
 requester uuid not null references auth.users(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','accepted','declined')),
 created timestamptz not null default clock_timestamp(), decided_at timestamptz,
 unique(project,requester)
);
alter table edu.project_mentor_requests enable row level security;
revoke all on edu.project_mentor_requests from public,anon,authenticated;

create function public.edu_project_mentor_request(operation text,pid uuid,request_id uuid default null)
 returns jsonb language plpgsql security definer set search_path=pg_catalog as $f$
declare me uuid:=auth.uid(); leader uuid; pending edu.project_mentor_requests%rowtype; role_now text;
begin
 if me is null or not edu.allowed(me) or pid is null or operation is null then raise insufficient_privilege;end if;
 if operation='request' then
   if not public.edu_project_supervisor() then raise insufficient_privilege;end if;
   perform pg_advisory_xact_lock(hashtextextended('edu:mentor-requests:'||me,0));
   if (select count(*) from edu.project_mentor_requests r where r.requester=me and r.created>clock_timestamp()-interval '1 day')>=6
   then raise exception 'mentor_request_rate_limit'; end if;
   select owner_id into leader from public.projects where id=pid for share;
   if not found or leader=me or not edu.allowed(leader)
      or exists(select 1 from edu.blocks b where (b.uid,b.target) in ((me,leader),(leader,me)))
      or exists(select 1 from public.project_members m where m.project_id=pid and m.user_id=me)
   then return jsonb_build_object('received',true);end if;
   insert into edu.project_mentor_requests(project,requester) values(pid,me)
    on conflict(project,requester) do update set status='pending',created=clock_timestamp(),decided_at=null
    where edu.project_mentor_requests.status='declined' and edu.project_mentor_requests.decided_at<clock_timestamp()-interval '1 day'
    returning * into pending;
   if found then
     insert into edu.notes(uid,title,link) values(leader,'Запрос на наставничество в проекте','/projects/'||pid||'?tab=members');
   end if;
   return jsonb_build_object('received',true);
 end if;
 select owner_id into leader from public.projects where id=pid for update;
 if not found or leader is distinct from me then raise insufficient_privilege;end if;
 if operation='list' then
   return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',edu.actor_label(r.requester),'created',r.created) order by r.created)
    from edu.project_mentor_requests r where r.project=pid and r.status='pending' and edu.allowed(r.requester)),'[]'::jsonb);
 end if;
 if operation not in ('approve','decline') or request_id is null then raise insufficient_privilege;end if;
 select * into pending from edu.project_mentor_requests where id=request_id and project=pid and status='pending' for update;
 if not found then raise insufficient_privilege;end if;
 if operation='approve' then
   if not edu.allowed(pending.requester) or
      not (coalesce(edu.is_mentor(pending.requester),false)
       or exists(select 1 from public.profiles f where f.id=pending.requester and f.role='teacher')
       or exists(select 1 from edu.contest_support z join edu.contest_entries e on e.id=z.entry join edu.contest_seasons s on s.id=e.season
          where z.teacher=pending.requester and e.state in ('submitted','revision','scored') and s.published_at is null))
      or exists(select 1 from edu.blocks b where (b.uid,b.target) in ((me,pending.requester),(pending.requester,me)))
   then raise insufficient_privilege;end if;
   insert into public.project_members(project_id,user_id,role) values(pid,pending.requester,'mentor') on conflict(project_id,user_id) do nothing;
   select m.role into role_now from public.project_members m where m.project_id=pid and m.user_id=pending.requester;
   if role_now is distinct from 'mentor' then raise exception 'existing_project_role';end if;
   insert into edu.notes(uid,title,link) values(pending.requester,'Руководитель принял запрос на наставничество','/projects/'||pid||'?tab=discussion');
 end if;
 update edu.project_mentor_requests set status=case when operation='approve' then 'accepted' else 'declined' end,decided_at=clock_timestamp() where id=pending.id;
 return jsonb_build_object('saved',true);
end $f$;
revoke all on function public.edu_project_mentor_request(text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.edu_project_mentor_request(text,uuid,uuid) to authenticated;
