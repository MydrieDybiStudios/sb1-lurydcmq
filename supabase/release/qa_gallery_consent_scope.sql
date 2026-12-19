-- Gallery opt-in never exposes project titles, excerpts or scores in contest outcomes.
create or replace function edu.contest_results(season_id uuid, maximum integer)
returns jsonb language sql stable security definer set search_path='pg_catalog' as $fn$
 select coalesce(jsonb_agg(jsonb_build_object('place',e.place,'hidden',true)
 order by e.place,e.created,e.id),'[]'::jsonb)
 from edu.contest_entries e where e.season=$1 and e.place is not null
$fn$;
revoke all on function edu.contest_results(uuid,integer) from public,anon,authenticated;
