create table edu.project_activity_cutoffs(
 project uuid primary key references public.projects(id) on delete cascade,
 through_id bigint not null,
 changed_at timestamptz not null default clock_timestamp()
);
alter table edu.project_activity_cutoffs enable row level security;
revoke all on edu.project_activity_cutoffs from public,anon,authenticated;

create function public.edu_clear_project_activity(pid uuid) returns boolean
language plpgsql security definer set search_path=pg_catalog as $f$
declare leader uuid; cutoff bigint;
begin
 if auth.uid() is null or not edu.allowed(auth.uid()) then raise insufficient_privilege;end if;
 select owner_id into leader from public.projects where id=pid for update;
 if leader is distinct from auth.uid() then raise insufficient_privilege;end if;
 select coalesce(max(id),0) into cutoff from edu.project_activity where project=pid;
 insert into edu.project_activity_cutoffs(project,through_id) values(pid,cutoff)
 on conflict(project) do update set through_id=greatest(edu.project_activity_cutoffs.through_id,excluded.through_id),changed_at=clock_timestamp();
 return true;
end $f$;
revoke all on function public.edu_clear_project_activity(uuid) from public,anon,authenticated;
grant execute on function public.edu_clear_project_activity(uuid) to authenticated;

do $patch$
declare src text; marker text:='select id,kind,created from project_activity where project=$1 order by id desc limit 40';
begin
 select pg_get_functiondef('public.edu_project_journal(uuid,text,text)'::regprocedure) into strict src;
 if strpos(src,marker)=0 then raise exception 'Project journal reader changed';end if;
 execute replace(src,marker,'select a.id,a.kind,a.created from project_activity a where a.project=$1 and a.id>coalesce((select c.through_id from edu.project_activity_cutoffs c where c.project=$1),0) order by a.id desc limit 40');
end $patch$;
