create function public.edu_project_chat_teachers(pid uuid) returns table(user_id uuid, display_name text)
language sql stable security definer set search_path=pg_catalog as $fn$
 select distinct z.teacher,coalesce(nullif(trim(concat_ws(' ',f.first_name,f.last_name)),''),'Педагог')
 from edu.contest_support z join edu.contest_entries e on e.id=z.entry
 join edu.contest_seasons s on s.id=e.season join public.projects p on p.id=e.project and p.owner_id=e.owner_id
 left join public.profiles f on f.id=z.teacher
 where e.project=$1 and z.teacher is not null and z.teacher_chat_since is not null and e.state in ('submitted','revision','scored')
 and s.published_at is null and edu.allowed(z.teacher)
 and (public.edu_project_access($1) or public.edu_teacher_chat_since($1) is not null)
 limit 30
$fn$;
revoke all on function public.edu_project_chat_teachers(uuid) from public,anon,authenticated;
grant execute on function public.edu_project_chat_teachers(uuid) to authenticated;
