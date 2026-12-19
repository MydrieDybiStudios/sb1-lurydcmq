-- After edu.sql. Restricted to members by the same predicate as edu_roster.
create function public.edu_team_directory(pid uuid)
returns table(user_id uuid, role text, first_name text, last_name text)
language sql stable security definer set search_path = pg_catalog as $$
  select m.user_id, m.role::text, p.first_name::text, p.last_name::text
  from public.project_members m
  left join public.profiles p on p.id = m.user_id
  where m.project_id = pid and public.edu_project_access(pid)
$$;
revoke all on function public.edu_team_directory(uuid) from public, anon;
grant execute on function public.edu_team_directory(uuid) to authenticated;
notify pgrst, 'reload schema';
