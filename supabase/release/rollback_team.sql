-- Before rollback.sql.
drop function public.edu_team_directory(uuid);
notify pgrst, 'reload schema';
