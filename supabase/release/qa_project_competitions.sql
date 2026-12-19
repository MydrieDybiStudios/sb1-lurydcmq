-- Staging candidate: private project showcase and material-based competition.
-- Requires final defense assessment, defense storage ACL and the server XP ledger.
create table edu.contest_gallery (
 project uuid primary key references public.projects(id) on delete cascade,
 owner_id uuid not null references auth.users(id) on delete cascade,
 title text not null, summary text not null, published_at timestamptz not null default now()
);
create table edu.contest_seasons (
 id uuid primary key default gen_random_uuid(), creator uuid references auth.users(id) on delete set null,
 title text not null, description text not null, opens_at timestamptz not null, closes_at timestamptz not null,
 rubric jsonb not null, maximum integer not null, published_at timestamptz,
 check(closes_at>opens_at), check(maximum between 1 and 1000)
);
create table edu.contest_entries (
 id uuid primary key default gen_random_uuid(),
 season uuid not null references edu.contest_seasons(id),
 project uuid references public.projects(id) on delete set null,
 owner_id uuid references auth.users(id) on delete set null,
 team uuid[] not null, title text not null, goal text not null, contact_url text,
 state text not null default 'submitted' check(state in ('submitted','revision','rejected','scored')),
 scores jsonb, earned integer check(earned between 0 and 1000), comment text not null default '', reviewer uuid references auth.users(id) on delete set null,
 revision integer not null default 1 check(revision>0), place integer check(place>0), created timestamptz not null default now(),
 unique(season,project), check((state='scored')=(scores is not null and earned is not null))
);
create table edu.contest_materials (
 entry uuid not null references edu.contest_entries(id) on delete cascade,
 file_id uuid not null, primary key(entry,file_id)
);
create index contest_entries_state on edu.contest_entries(season,state,created);
alter table edu.contest_gallery enable row level security;
alter table edu.contest_seasons enable row level security;
alter table edu.contest_entries enable row level security;
alter table edu.contest_materials enable row level security;
revoke all on edu.contest_gallery,edu.contest_seasons,edu.contest_entries,edu.contest_materials from public,anon,authenticated;

create function edu.contest_safe_copy(v text, lo integer, hi integer) returns boolean
 language sql immutable security invoker set search_path=pg_catalog as $$
 select v is not null and char_length(v) between lo and hi
 and v !~* '(https?://|www\.|[[:alnum:]_.%+-]+@[[:alnum:].-]+[.][[:alpha:]]{2,}|[+]?([0-9][ .()-]*){8,})'
 and replace(replace(replace(v,chr(9),''),chr(10),''),chr(13),'') !~ '[[:cntrl:]]'
$$;
create function edu.contest_reviewer(e edu.contest_entries, me uuid) returns boolean
 language sql stable security definer set search_path=pg_catalog as $$
 select me is not null and edu.allowed(me) and public.is_admin() is true
  and e.project is not null and e.owner_id is not null and not (me=any(e.team))
  and exists(select 1 from public.projects p where p.id=e.project and p.owner_id=e.owner_id and p.owner_id<>me)
  and not exists(select 1 from public.project_members m where m.project_id=e.project and m.user_id=me)
$$;
create function edu.contest_file_path(v text, p uuid) returns boolean
 language sql immutable security invoker set search_path=pg_catalog as $$
 select v like 'project/'||p||'/%' and array_length(string_to_array(v,'/'),1)=3
 and v ~ '[/][0-9a-f_-]+[.](pdf|webp)$'
$$;
create function edu.can_download_contest_file(object_name text) returns boolean
 language sql stable security definer set search_path=pg_catalog as $$
 select storage.allow_only_operation('storage.object.get_authenticated')
   and exists(select 1 from edu.contest_materials m join edu.contest_entries e on e.id=m.entry
       join edu.contest_seasons s on s.id=e.season
       join public.project_files f on f.id=m.file_id and f.project_id=e.project
        where e.state='submitted' and s.published_at is null and f.file_url=object_name 
          and edu.contest_file_path(f.file_url,e.project) and edu.contest_reviewer(e,auth.uid()))
$$;
alter policy edu_guard_read on storage.objects using (
 bucket_id<>'edu-private' or public.edu_media_access(name,false) or edu.can_download_defense_file(name)
 or edu.can_download_contest_file(name)
);
create policy edu_contest_review_download on storage.objects for select to authenticated
 using(bucket_id='edu-private' and edu.can_download_contest_file(name));

create function edu.contest_entry_view(e edu.contest_entries, allow_path boolean) returns jsonb
 language sql stable security definer set search_path=pg_catalog as $$
 select jsonb_build_object('id',e.id,'season_id',e.season,'project_id',e.project,
  'title',e.title,'goal',e.goal,'summary',e.goal,'contact_url',case when auth.uid()=e.owner_id or (e.state='submitted' and edu.contest_reviewer(e,auth.uid()) and exists(select 1 from edu.contest_seasons s where s.id=e.season and s.published_at is null)) then e.contact_url end,'state',e.state,'scores',e.scores,'earned',e.earned,
  'comment',e.comment,'revision',e.revision,'place',e.place,'publication_consent',coalesce(edu.project_publication_ready(e.project,null) and exists(select 1 from public.projects p where p.id=e.project and btrim(p.title)=e.title),false),'materials',coalesce((
   select jsonb_agg(jsonb_build_object('id',f.id,'name',f.file_name,'path',
     case when allow_path then f.file_url end) order by f.file_name,f.id)
   from edu.contest_materials m join public.project_files f on f.id=m.file_id and f.project_id=e.project
   where m.entry=e.id and edu.contest_file_path(f.file_url,e.project)
  ),'[]'::jsonb))
$$;
create function edu.contest_season_view(s edu.contest_seasons) returns jsonb
 language sql immutable security invoker set search_path=pg_catalog as $$
 select jsonb_build_object('id',s.id,'title',s.title,'description',s.description,'opens_at',s.opens_at,'closes_at',s.closes_at,
 'rubric',s.rubric,'maximum',s.maximum,'state',case when s.published_at is null then 'open' else 'published' end,'published_at',s.published_at)
$$;
create function edu.contest_results(season_id uuid, maximum integer) returns jsonb
 language sql stable security definer set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(case when shown.allowed then
    jsonb_build_object('title',e.title,'place',e.place,'earned',e.earned,'maximum',$2,'hidden',false)
   else jsonb_build_object('place',e.place,'hidden',true) end
   order by e.place,e.created,e.id),'[]'::jsonb)
 from edu.contest_entries e
 cross join lateral (select coalesce(edu.project_publication_ready(e.project,null)
    and exists(select 1 from public.projects p where p.id=e.project and btrim(p.title)=e.title),false) allowed) shown
 where e.season=$1 and e.place is not null
$$;

create function public.edu_competition(operation text, payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
 me uuid:=auth.uid(); is_mgr boolean; s edu.contest_seasons%rowtype; e edu.contest_entries%rowtype;
 pid uuid; sid uuid; rid uuid; headline text; blurb text; title_copy text; social text;
 rubric jsonb; scored jsonb; cap integer; total integer; value integer; idx integer;
 start_at timestamptz; close_at timestamptz; action text; remark text; picked uuid[];
 result jsonb; rec record; members uuid[]; offset_from integer;
begin
 if me is null or not edu.allowed(me) then raise exception 'active account required' using errcode='42501'; end if;
 if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>24000
 then raise exception 'invalid payload' using errcode='22023'; end if;
 is_mgr:=public.is_admin() is true;
 offset_from:=greatest(0,least(coalesce((payload->>'offset')::integer,0),2000));
 if operation='gallery_list' then
   return (select coalesce(jsonb_agg(to_jsonb(q) order by q.published_at desc,q.project_id),'[]'::jsonb)
    from (select g.project project_id,g.title,g.summary,d.earned,d.maximum,g.published_at,
      null::text as author_handle
     from edu.contest_gallery g join public.projects p on p.id=g.project and p.owner_id=g.owner_id
      join edu.defense_plans d on d.project=g.project and d.graded is not null
      join edu.project_defense st on st.project=g.project and st.state='approved'
     where edu.allowed(g.owner_id) and btrim(p.title)=g.title and edu.project_publication_ready(g.project,g.summary)
     order by g.published_at desc,g.project limit 50 offset offset_from) q);
 elsif operation='gallery_mine' then
   return (select coalesce(jsonb_agg(to_jsonb(q) order by q.title,q.project_id),'[]'::jsonb)
    from (select p.id project_id,p.title,coalesce(g.summary,'') summary,d.earned,d.maximum,(g.project is not null and btrim(p.title)=g.title and edu.project_publication_ready(p.id,g.summary)) published,edu.project_publication_ready(p.id,null) consent_ready
     from public.projects p join edu.defense_plans d on d.project=p.id and d.graded is not null
      join edu.project_defense st on st.project=p.id and st.state='approved'
      left join edu.contest_gallery g on g.project=p.id and g.owner_id=me
     where p.owner_id=me order by p.title,p.id limit 50 offset offset_from) q);
 elsif operation in ('gallery_publish','gallery_unpublish') then
   pid:=(payload->>'project_id')::uuid;
   select btrim(p.title) into title_copy from public.projects p where p.id=pid and p.owner_id=me for update;
   if not found then raise exception 'project owner required' using errcode='42501'; end if;
   if operation='gallery_unpublish' then
     delete from edu.contest_gallery where project=pid and owner_id=me;
     return 'true'::jsonb;
   end if;
   blurb:=btrim(payload->>'summary');
   if not edu.contest_safe_copy(title_copy,3,150) or not edu.contest_safe_copy(blurb,10,600)
   then raise exception 'provide a short safe public title and summary' using errcode='22023'; end if;
   if not exists(select 1 from edu.defense_plans d join edu.project_defense v on v.project=d.project
                 where d.project=pid and d.graded is not null and v.state='approved')
   then raise exception 'final assessment required' using errcode='22023'; end if;
   if not coalesce(edu.project_publication_ready(pid,blurb),false) then raise exception 'all current contributors must authorize publication' using errcode='42501'; end if;
   insert into edu.contest_gallery(project,owner_id,title,summary) values(pid,me,title_copy,blurb)
    on conflict(project) do update set owner_id=me,title=excluded.title,summary=excluded.summary,published_at=now();
   return 'true'::jsonb;
 elsif operation='list' then
   return (select coalesce(jsonb_agg(edu.contest_season_view(q) order by q.closes_at desc,q.id),'[]'::jsonb)
    from (select * from edu.contest_seasons order by closes_at desc,id limit 50 offset offset_from) q);
 elsif operation='detail' then
   sid:=(payload->>'season_id')::uuid;
   select * into s from edu.contest_seasons where id=sid;
   if not found then raise exception 'season unavailable' using errcode='22023'; end if;
   return jsonb_build_object('season',edu.contest_season_view(s),'can_manage',is_mgr,
    'projects',coalesce((select jsonb_agg(to_jsonb(q) order by q.title,q.project_id)
      from (select p.id project_id,p.title,coalesce((select jsonb_agg(to_jsonb(f))
        from (select a.id,a.file_name name from public.project_files a where a.project_id=p.id
         and edu.contest_file_path(a.file_url,p.id) order by a.id limit 100) f),'[]'::jsonb) materials
       from public.projects p where p.owner_id=me order by p.title,p.id limit 50) q),'[]'::jsonb),
    'my_submissions',coalesce((select jsonb_agg(edu.contest_entry_view(x,true) order by x.created,x.id)
         from edu.contest_entries x join public.projects p on p.id=x.project and p.owner_id=x.owner_id
         where x.season=sid and me=any(x.team) and (p.owner_id=me or exists(select 1 from public.project_members m
           where m.project_id=p.id and m.user_id=me and m.role in ('member','moderator')))),'[]'::jsonb),
    'review_queue',case when is_mgr then coalesce((select jsonb_agg(edu.contest_entry_view(q,q.state='submitted' and s.published_at is null)
         order by q.created,q.id) from (select x.* from edu.contest_entries x where x.season=sid
          and edu.contest_reviewer(x,me) order by x.created,x.id limit 100 offset offset_from) q),'[]'::jsonb) else '[]'::jsonb end,
    'results',case when s.published_at is not null then edu.contest_results(s.id,s.maximum) else '[]'::jsonb end);
 elsif operation='season_create' then
   if not is_mgr then raise exception 'admin required' using errcode='42501'; end if;
   headline:=btrim(payload->>'title'); blurb:=btrim(payload->>'description');
   start_at:=(payload->>'opens_at')::timestamptz; close_at:=(payload->>'closes_at')::timestamptz; rubric:=payload->'rubric';
   if not edu.contest_safe_copy(headline,4,100) or blurb is null or length(blurb) not between 10 and 1000
      or start_at is null or close_at is null or not isfinite(start_at) or not isfinite(close_at)
      or close_at<=greatest(start_at,now()) or close_at-start_at>interval '1 year'
      or jsonb_typeof(rubric) is distinct from 'array'
   then raise exception 'invalid competition season' using errcode='22023'; end if;
   if jsonb_array_length(rubric) not between 1 and 10 then raise exception 'invalid rubric length' using errcode='22023'; end if;
   cap:=0;
   for rec in select j.value as criterion from jsonb_array_elements(rubric) j loop
     if not edu.contest_safe_copy(btrim(rec.criterion->>'title'),2,100) or jsonb_typeof(rec.criterion->'max') is distinct from 'number'
        or (rec.criterion->>'max') !~ '^[0-9]{1,4}$'
     then raise exception 'invalid rubric criterion' using errcode='22023'; end if;
     value:=(rec.criterion->>'max')::integer;
     if value not between 1 and 1000 then raise exception 'invalid rubric points' using errcode='22023'; end if;
     cap:=cap+value;
   end loop;
   if cap>1000 then raise exception 'points cap exceeded' using errcode='22023'; end if;
   insert into edu.contest_seasons(creator,title,description,opens_at,closes_at,rubric,maximum)
    values(me,headline,blurb,start_at,close_at,rubric,cap) returning * into s;
   insert into edu.audit(actor,action,reason) values(me,'contest_created',s.title);
   return edu.contest_season_view(s);
 elsif operation='submit' then
   sid:=(payload->>'season_id')::uuid; pid:=(payload->>'project_id')::uuid; blurb:=btrim(coalesce(payload->>'goal',payload->>'summary'));
   social:=nullif(btrim(coalesce(payload->>'contact_url','')),'');
   if social is not null and (length(social)>100 or social !~* '^https://(t[.]me/[a-z0-9_]{5,32}|vk[.]com/[a-z0-9_.]{3,64})/?$')
   then raise exception 'use a valid optional Telegram or VK profile HTTPS link' using errcode='22023'; end if;
   select * into s from edu.contest_seasons where id=sid for update;
   if not found or s.published_at is not null or now()<s.opens_at or now()>=s.closes_at
    then raise exception 'submission period is closed' using errcode='22023'; end if;
   select btrim(p.title) into title_copy from public.projects p where p.id=pid and p.owner_id=me for update;
   if not found then raise exception 'project owner required' using errcode='42501'; end if;
   if payload->'publish_consent' is distinct from 'true'::jsonb or not edu.contest_safe_copy(title_copy,3,150)
       or not edu.contest_safe_copy(blurb,10,600)
   then raise exception 'safe title and summary with consent required' using errcode='22023'; end if;
   if payload ? 'material_ids' and jsonb_typeof(payload->'material_ids') is distinct from 'array'
   then raise exception 'invalid materials' using errcode='22023'; end if;
   select coalesce(array_agg(distinct f.value::uuid order by f.value::uuid),'{}') into picked
    from jsonb_array_elements_text(coalesce(payload->'material_ids','[]'::jsonb)) as f(value);
   if cardinality(picked)>20 or exists(select 1 from unnest(picked) as pick(fid)
       where pick.fid is null or not exists(select 1 from public.project_files f where f.id=pick.fid and f.project_id=pid
           and edu.contest_file_path(f.file_url,pid)))
   then raise exception 'invalid materials' using errcode='22023'; end if;
   select array_agg(k.uid order by k.uid) into members from
    (select me as uid union select user_id from public.project_members where project_id=pid and role in ('owner','member','moderator')) k
    where edu.allowed(k.uid);
   select * into e from edu.contest_entries where season=sid and project=pid for update;
   if found then
     if e.owner_id is distinct from me or e.state not in ('revision','submitted') then raise exception 'entry cannot be resubmitted' using errcode='22023'; end if;
     if e.state='submitted' then
       if e.title=title_copy and e.goal=blurb and (e.contact_url is not distinct from social) and picked=(select coalesce(array_agg(file_id order by file_id),'{}')
                  from edu.contest_materials where entry=e.id) then return edu.contest_entry_view(e,true); end if;
       raise exception 'wait for review before resubmitting' using errcode='22023';
     end if;
     update edu.contest_entries set team=members,title=title_copy,goal=blurb,contact_url=social,state='submitted',scores=null,earned=null,
        comment='',reviewer=null,revision=revision+1 where id=e.id returning * into e;
   else
     if (select count(*) from edu.contest_entries x where x.season=sid and x.owner_id=me)>=10
     then raise exception 'owner entry limit exceeded' using errcode='22023'; end if;
     insert into edu.contest_entries(season,project,owner_id,team,title,goal,contact_url)
      values(sid,pid,me,members,title_copy,blurb,social) returning * into e;
   end if;
   delete from edu.contest_materials where entry=e.id;
   insert into edu.contest_materials(entry,file_id) select e.id,unnest(picked);
   return edu.contest_entry_view(e,true);
 elsif operation='review' then
   if not is_mgr then raise exception 'admin required' using errcode='42501'; end if;
   rid:=(payload->>'submission_id')::uuid;
   select season into sid from edu.contest_entries where id=rid;
   if not found then raise exception 'entry unavailable' using errcode='22023'; end if;
   select * into s from edu.contest_seasons where id=sid for update;
   select * into e from edu.contest_entries where id=rid for update;
   if not edu.contest_reviewer(e,me) then raise exception 'independent admin required' using errcode='42501'; end if;
   if s.published_at is not null or e.state<>'submitted' then raise exception 'entry cannot be reviewed' using errcode='22023'; end if;
   if (payload->>'expected_revision')::integer is distinct from e.revision then raise exception 'stale revision' using errcode='40001'; end if;
   action:=payload->>'decision'; remark:=btrim(payload->>'comment'); scored:=null; total:=null;
   if action is null or action not in ('score','revision','reject') or remark is null or length(remark) not between 8 and 600
     then raise exception 'invalid review' using errcode='22023'; end if;
   if action='score' then
     scored:=payload->'scores'; total:=0;
     if jsonb_typeof(scored) is distinct from 'array' or jsonb_array_length(scored)<>jsonb_array_length(s.rubric)
       then raise exception 'invalid score dimensions' using errcode='22023'; end if;
     for idx in 0..jsonb_array_length(scored)-1 loop
       if jsonb_typeof(scored->idx) is distinct from 'number' or (scored->>idx) !~ '^[0-9]{1,4}$'
        then raise exception 'invalid score' using errcode='22023'; end if;
       value:=(scored->>idx)::integer;
       if value>(s.rubric->idx->>'max')::integer then raise exception 'score exceeds criterion cap' using errcode='22023'; end if;
       total:=total+value;
     end loop;
   end if;
   update edu.contest_entries set state=case action when 'score' then 'scored' when 'reject' then 'rejected' else 'revision' end,
    scores=scored,earned=total,reviewer=me,comment=remark,revision=revision+1 where id=rid returning * into e;
   if action<>'score' then
     insert into edu.notes(uid,title,link) values(e.owner_id,
       case when action='revision' then 'Заявка возвращена на доработку: ' else 'Заявка отклонена: ' end||s.title,
       '/competitions?season='||sid);
   end if;
   insert into edu.audit(actor,target,action,reason) values(me,e.owner_id,'contest_'||action,left(remark,500));
   return edu.contest_entry_view(e,false);
 elsif operation='publish' then
   if not is_mgr then raise exception 'admin required' using errcode='42501'; end if;
   sid:=(payload->>'season_id')::uuid;
   select * into s from edu.contest_seasons where id=sid for update;
   if not found or now()<s.closes_at then raise exception 'season is still collecting entries' using errcode='22023'; end if;
   if s.published_at is not null then return edu.contest_results(s.id,s.maximum); end if;
   if exists(select 1 from edu.contest_entries x join public.projects p on p.id=x.project and p.owner_id=x.owner_id
          where x.season=sid and x.state='submitted' and edu.allowed(x.owner_id))
    then raise exception 'review all pending entries before publishing' using errcode='22023'; end if;
   with ranked as (
     select x.id,rank() over(order by x.earned desc)::integer place from edu.contest_entries x
      join public.projects p on p.id=x.project and p.owner_id=x.owner_id
      where x.season=sid and x.state='scored' and x.reviewer is not null and edu.allowed(x.owner_id)
       and p.owner_id<>x.reviewer and not exists(select 1 from public.project_members m where m.project_id=x.project and m.user_id=x.reviewer)
   ) update edu.contest_entries x set place=r.place from ranked r where x.id=r.id;
   update edu.contest_seasons set published_at=now() where id=sid;
   insert into edu.notes(uid,title,link)
    select distinct m.uid,'Опубликованы итоги конкурса: '||s.title,'/competitions?season='||sid
    from edu.contest_entries x cross join lateral unnest(x.team) m(uid)
    where x.season=sid and edu.allowed(m.uid);
   for rec in select m.uid,min(x.place) best from edu.contest_entries x cross join lateral unnest(x.team) m(uid)
      where x.season=sid and x.place<=3 and edu.allowed(m.uid) group by m.uid order by m.uid loop
      perform edu.xp_contest_award(rec.uid,sid,rec.best);
   end loop;
   insert into edu.audit(actor,action,reason) values(me,'contest_published',s.title);
   return edu.contest_results(s.id,s.maximum);
 end if;
 raise exception 'unknown competition operation' using errcode='22023';
end $$;
revoke all on function edu.contest_safe_copy(text,int,int),edu.contest_file_path(text,uuid),
 edu.contest_reviewer(edu.contest_entries,uuid),edu.contest_entry_view(edu.contest_entries,boolean),
 edu.contest_season_view(edu.contest_seasons),edu.contest_results(uuid,int),
 edu.can_download_contest_file(text),public.edu_competition(text,jsonb) from public,anon,authenticated;
grant execute on function edu.can_download_contest_file(text) to anon,authenticated,service_role;
grant execute on function public.edu_competition(text,jsonb) to authenticated;
notify pgrst, 'reload schema';

