-- An opt-in adds the project to the administrators' review queue, not to the public gallery.
create function public.edu_admin_contest_gallery_queue() returns jsonb
language plpgsql stable security definer set search_path='pg_catalog' as $fn$
begin
 if edu.allowed(auth.uid()) is not true or public.is_admin() is not true then raise insufficient_privilege; end if;
 return (select coalesce(jsonb_agg(to_jsonb(q) order by q.checked_at desc nulls last,q.project_id),'[]'::jsonb)
 from (
  select p.id project_id,p.title,chosen.season_id,chosen.season_title,chosen.entry_state,
    pref.updated_at checked_at,
    edu.project_publication_ready(p.id,null) team_ready,
    exists(select 1 from edu.defense_plans dp join edu.project_defense ds on ds.project=dp.project
      where dp.project=p.id and dp.graded is not null and ds.state='approved') defense_graded,
    exists(select 1 from edu.contest_gallery g where g.project=p.id and g.owner_id=p.owner_id
      and g.title=btrim(p.title) and edu.project_publication_ready(g.project,g.summary)) published
  from public.projects p
  join lateral (
    select s.id season_id,s.title season_title,e.state entry_state
    from edu.contest_entries e join edu.contest_seasons s on s.id=e.season
    where e.project=p.id and e.owner_id=p.owner_id and e.state in ('submitted','revision','scored')
    order by e.created desc,e.id limit 1
  ) chosen on true
  left join edu.project_gallery_intents pref on pref.project=p.id and pref.actor=p.owner_id and pref.title=p.title and pref.intended
  left join edu.project_publication_candidate pc on pc.project_id=p.id
  left join edu.project_publication_drafts pd on pd.id=pc.draft_id and pd.project_title=p.title
  left join edu.project_consent_config conf on conf.purpose='publication'
  left join edu.project_consent_config license on license.purpose='display_rights'
  where edu.allowed(p.owner_id) and (pref.intended is true or (pd.id is not null
   and edu.project_consent_valid(p.owner_id,'publication',conf.active_version,pd.id) is true
   and edu.project_consent_valid(p.owner_id,'display_rights',license.active_version,pd.id) is true))
  order by pref.updated_at desc nulls last,p.id limit 100
 ) q);
end $fn$;
revoke all on function public.edu_admin_contest_gallery_queue() from public,anon,authenticated;
grant execute on function public.edu_admin_contest_gallery_queue() to authenticated;