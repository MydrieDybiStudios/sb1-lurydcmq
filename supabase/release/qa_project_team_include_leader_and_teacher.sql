create or replace function public.edu_team_directory(pid uuid)
returns table(user_id uuid,role text,first_name text,last_name text)
language sql stable security definer set search_path to 'pg_catalog' as $fn$
 with allowed_project as (
   select p.id,p.owner_id from public.projects p
   where p.id=pid and public.edu_project_access(pid)
 ), roster as (
   select p.owner_id as user_id,'owner'::text as role from allowed_project p where p.owner_id is not null
   union all
   select m.user_id,m.role::text
   from allowed_project p join public.project_members m on m.project_id=p.id
   where m.user_id is distinct from p.owner_id
 )
 select r.user_id,r.role,f.first_name::text,f.last_name::text
 from roster r left join public.profiles f on f.id=r.user_id
 order by case r.role when 'owner' then 0 when 'moderator' then 1 when 'mentor' then 2 else 3 end,r.user_id
$fn$;
revoke all on function public.edu_team_directory(uuid) from public,anon,authenticated;
grant execute on function public.edu_team_directory(uuid) to authenticated;