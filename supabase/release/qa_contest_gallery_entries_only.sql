create function edu.contest_gallery_participates(pid uuid,owner_id uuid) returns boolean
language sql stable security definer set search_path=pg_catalog as $f$
 select exists(select from edu.contest_entries e where e.project=$1 and e.owner_id=$2 and e.state in ('submitted','revision','scored'))
$f$;
revoke all on function edu.contest_gallery_participates(uuid,uuid) from public,anon,authenticated;

do $patch$
declare src text;
 a text:='where edu.allowed(g.owner_id) and btrim(p.title)=g.title and edu.project_publication_ready(g.project,g.summary)';
 b text:='where p.owner_id=me order by p.title,p.id limit 50 offset offset_from) q);';
 c text:='if not coalesce(edu.project_publication_ready(pid,blurb),false) then raise exception';
begin
 select pg_get_functiondef('edu.contest_dispatch_v1(text,jsonb)'::regprocedure) into strict src;
 if strpos(src,a)=0 or strpos(src,b)=0 or strpos(src,c)=0 then raise exception 'Gallery dispatcher does not match expected version';end if;
 src:=replace(src,a,a||' and edu.contest_gallery_participates(g.project,g.owner_id)');
 src:=replace(src,b,'where p.owner_id=me and edu.contest_gallery_participates(p.id,p.owner_id) order by p.title,p.id limit 50 offset offset_from) q);');
 src:=replace(src,c,'if not edu.contest_gallery_participates(pid,me) then raise exception ''contest participation required'' using errcode=''22023''; end if;'||chr(10)||'   '||c);
 execute src;
end $patch$;
