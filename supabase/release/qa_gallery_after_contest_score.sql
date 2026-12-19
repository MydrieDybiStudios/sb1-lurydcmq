-- The final contest jury score, not an unrelated defense record, opens publication.
create function edu.contest_gallery_grade(pid uuid,owner_id uuid)
returns table(earned integer,maximum integer)
language sql stable security definer set search_path=pg_catalog as $f$
 select candidate.earned,candidate.maximum from (
   select e.state,e.earned,e.reviewer,s.maximum
   from edu.contest_entries e join edu.contest_seasons s on s.id=e.season
   where e.project=$1 and e.owner_id=$2 and e.state in ('submitted','revision','scored')
   order by e.created desc,e.id limit 1
 ) candidate where candidate.state='scored' and candidate.earned is not null and candidate.reviewer is not null
$f$;
revoke all on function edu.contest_gallery_grade(uuid,uuid) from public,anon,authenticated;

do $patch$
declare src text; admin_src text;
 gall_old text := $m$join edu.defense_plans d on d.project=g.project and d.graded is not null
      join edu.project_defense st on st.project=g.project and st.state='approved'$m$;
 mine_old text := $m$join edu.defense_plans d on d.project=p.id and d.graded is not null
      join edu.project_defense st on st.project=p.id and st.state='approved'$m$;
 grade_old text := $m$if not exists(select 1 from edu.defense_plans d join edu.project_defense v on v.project=d.project
                 where d.project=pid and d.graded is not null and v.state='approved')
   then raise exception 'final assessment required' using errcode='22023'; end if;$m$;
 admin_old text := $m$exists(select 1 from edu.defense_plans dp join edu.project_defense ds on ds.project=dp.project
      where dp.project=p.id and dp.graded is not null and ds.state='approved') defense_graded$m$;
begin
 select pg_get_functiondef('edu.contest_dispatch_v1(text,jsonb)'::regprocedure) into strict src;
 select pg_get_functiondef('public.edu_admin_contest_gallery_queue()'::regprocedure) into strict admin_src;
 if strpos(src,gall_old)=0 or strpos(src,mine_old)=0 or strpos(src,grade_old)=0 or strpos(admin_src,admin_old)=0
 then raise exception 'Unexpected gallery function version';end if;
 src:=replace(src,gall_old,'join lateral edu.contest_gallery_grade(g.project,p.owner_id) d on true');
 src:=replace(src,mine_old,'join lateral edu.contest_gallery_grade(p.id,p.owner_id) d on true');
 src:=replace(src,grade_old,'if not exists(select 1 from edu.contest_gallery_grade(pid,me)) then raise exception ''final contest score required'' using errcode=''22023''; end if;');
 admin_src:=replace(admin_src,admin_old,'exists(select from edu.contest_gallery_grade(p.id,p.owner_id)) defense_graded, (select count(*)=2 from edu.project_consent_config) publication_enabled');
 execute src;
 execute admin_src;
end $patch$;
