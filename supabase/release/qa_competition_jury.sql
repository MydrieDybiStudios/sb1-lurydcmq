-- After qa_project_competitions.sql. Dedicated season jury and immutable decisions.
create table edu.contest_jurors(
 season uuid not null references edu.contest_seasons(id),
 person uuid not null references auth.users(id) on delete cascade,
 appointed_by uuid references auth.users(id) on delete set null,
 appointed_at timestamptz not null default now(),active boolean not null default true,
 primary key(season,person)
);
create table edu.contest_assignments(
 entry uuid primary key references edu.contest_entries(id) on delete cascade,
 season uuid not null,person uuid not null,assigned_at timestamptz not null default now(),
 foreign key(season,person) references edu.contest_jurors(season,person) on delete cascade
);
create index contest_jury_load on edu.contest_assignments(season,person);
alter table edu.contest_jurors enable row level security;
alter table edu.contest_assignments enable row level security;
revoke all on edu.contest_jurors,edu.contest_assignments from public,anon,authenticated;

create function edu.contest_jury_eligible(e edu.contest_entries, candidate uuid)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select candidate is not null and edu.allowed(candidate)
  and e.project is not null and e.owner_id is not null and edu.allowed(e.owner_id)
  and candidate<>e.owner_id and not (candidate=any(e.team))
  and exists(select 1 from edu.contest_jurors j where j.season=e.season and j.person=candidate and j.active)
  and exists(select 1 from public.projects p where p.id=e.project and p.owner_id=e.owner_id)
  and not exists(select 1 from public.project_members m where m.project_id=e.project and m.user_id=candidate)
$$;
-- Existing competition material RLS and contact projections already call this function.
create or replace function edu.contest_reviewer(e edu.contest_entries, me uuid)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select me=auth.uid() and edu.contest_jury_eligible(e,me)
  and exists(select 1 from edu.contest_assignments a where a.entry=e.id and a.season=e.season and a.person=me)
$$;

-- Caller must hold this season's row lock for the entire assignment operation.
create function edu.contest_assign_pending(sid uuid, only_entry uuid default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare e edu.contest_entries%rowtype; candidate uuid; assigned integer:=0; waiting integer;
begin
 delete from edu.contest_assignments a using edu.contest_entries x
  where a.entry=x.id and x.season=sid and x.state in ('submitted','revision')
    and (only_entry is null or x.id=only_entry) and not edu.contest_jury_eligible(x,a.person);
 for e in select x.* from edu.contest_entries x
  where x.season=sid and x.state='submitted' and x.project is not null and edu.allowed(x.owner_id)
   and (only_entry is null or x.id=only_entry)
   and not exists(select 1 from edu.contest_assignments a where a.entry=x.id)
  order by x.created,x.id limit 100
 loop
   select j.person into candidate from edu.contest_jurors j
    where j.season=sid and edu.contest_jury_eligible(e,j.person)
    order by (select count(*) from edu.contest_assignments a where a.season=sid and a.person=j.person), random()
    limit 1;
   if candidate is not null then
     insert into edu.contest_assignments(entry,season,person) values(e.id,sid,candidate)
       on conflict(entry) do nothing;
     if found then
       assigned:=assigned+1;
       insert into edu.notes(uid,title,link) values(candidate,'Вам назначена конкурсная работа','/competition-jury?season='||sid);
     end if;
   end if;
 end loop;
 select count(*)::integer into waiting from edu.contest_entries x
 where x.season=sid and x.state='submitted' and x.project is not null and edu.allowed(x.owner_id)
   and not exists(select 1 from edu.contest_assignments a where a.entry=x.id and edu.contest_jury_eligible(x,a.person));
 return jsonb_build_object('assigned',assigned,'waiting',waiting);
end $$;
create function edu.contest_assigned_review(e edu.contest_entries,s edu.contest_seasons,payload jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare me uuid:=auth.uid(); rid uuid:=e.id; action text:=payload->>'decision'; remark text:=btrim(payload->>'comment');
 scored jsonb; total integer; idx integer; value integer;
begin
 if not coalesce(edu.contest_reviewer(e,me),false)
 then raise exception 'assigned independent juror required' using errcode='42501'; end if;
 if s.published_at is not null or e.state<>'submitted' then raise exception 'entry cannot be reviewed' using errcode='22023'; end if;
 if (payload->>'expected_revision')::integer is distinct from e.revision then raise exception 'stale revision' using errcode='40001'; end if;
 if action is null or action not in ('score','revision','reject') or remark is null or length(remark) not between 8 and 600
 then raise exception 'invalid review' using errcode='22023'; end if;
 if action='score' then
   scored:=payload->'scores'; total:=0;
   if jsonb_typeof(scored) is distinct from 'array'
   then raise exception 'invalid scores' using errcode='22023'; end if;
   if jsonb_array_length(scored)<>jsonb_array_length(s.rubric) then raise exception 'invalid score dimensions' using errcode='22023'; end if;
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
   insert into edu.notes(uid,title,link) values(e.owner_id,case when action='revision' then 'Заявка возвращена на доработку: '
    else 'Заявка отклонена: ' end||s.title,'/competitions?season='||s.id);
 end if;
 insert into edu.audit(actor,target,action,reason) values(me,e.owner_id,'contest_'||action,left(remark,500));
 return edu.contest_entry_view(e,false);
end $$;

alter function public.edu_competition(text,jsonb) set schema edu;
alter function edu.edu_competition(text,jsonb) rename to contest_dispatch_v1;
revoke all on function edu.contest_dispatch_v1(text,jsonb) from public,anon,authenticated,service_role;

create function public.edu_competition(operation text,payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare me uuid:=auth.uid(); admin_ok boolean; jury_ok boolean; h text; sid uuid; rid uuid; jid uuid;
 s edu.contest_seasons%rowtype; e edu.contest_entries%rowtype; base jsonb; q jsonb; jurors jsonb;
 offset_from integer;
begin
 if me is null or not edu.allowed(me) then raise exception 'active account required' using errcode='42501'; end if;
 if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>24000
 then raise exception 'invalid payload' using errcode='22023'; end if;
 admin_ok:=public.is_admin() is true;
 if operation not in ('detail','review','submit','jury_appoint','jury_revoke','assign_pending','jury_list') then
   return edu.contest_dispatch_v1(operation,payload);
 end if;
 if operation='jury_list' then
   return (select coalesce(jsonb_agg(edu.contest_season_view(y) order by y.closes_at desc,y.id),'[]'::jsonb)
     from (select z.* from edu.contest_seasons z join edu.contest_jurors j on j.season=z.id
      where j.person=me and j.active order by z.closes_at desc,z.id limit 100) y);
 end if;
 if operation='review' then
   rid:=(payload->>'submission_id')::uuid;
   select x.season into sid from edu.contest_entries x where x.id=rid;
   if not found then raise exception 'entry unavailable' using errcode='42501'; end if;
 else
   sid:=(payload->>'season_id')::uuid;
 end if;
 if operation='detail' then
   select * into s from edu.contest_seasons where id=sid;
 else
   select * into s from edu.contest_seasons where id=sid for update;
 end if;
 if not found then raise exception 'season unavailable' using errcode='22023'; end if;
 if operation='submit' then
   base:=edu.contest_dispatch_v1(operation,payload);
   perform edu.contest_assign_pending(sid,(base->>'id')::uuid);
   return base;
 elsif operation='review' then
   select * into e from edu.contest_entries where id=rid for update;
   if not found then raise exception 'entry unavailable' using errcode='42501'; end if;
   return edu.contest_assigned_review(e,s,payload);
 elsif operation in ('jury_appoint','jury_revoke','assign_pending') then
   if not admin_ok then raise exception 'administrator required' using errcode='42501'; end if;
   if s.published_at is not null then raise exception 'published season is immutable' using errcode='22023'; end if;
   if operation='assign_pending' then return edu.contest_assign_pending(sid); end if;
   h:=lower(btrim(coalesce(payload->>'handle','')));
   if h ~ '^@' then h:=substr(h,2); end if;
   if h !~ '^[a-z0-9_]{3,24}$' then raise exception 'exact account handle required' using errcode='22023'; end if;
   select p.uid into jid from edu.people p where p.handle=h;
   if not found or (operation='jury_appoint' and not edu.allowed(jid))
    then raise exception 'account unavailable' using errcode='22023'; end if;
   if operation='jury_appoint' then
     insert into edu.contest_jurors(season,person,appointed_by) values(sid,jid,me)
      on conflict(season,person) do update set active=true,appointed_by=excluded.appointed_by,appointed_at=now()
      where not edu.contest_jurors.active;
   else
     update edu.contest_jurors set active=false where season=sid and person=jid and active;
   end if;
   if found then
     insert into edu.audit(actor,target,action,reason)
      values(me,jid,case when operation='jury_appoint' then 'contest_juror_appointed' else 'contest_juror_revoked' end,s.title);
     if operation='jury_appoint' then
       insert into edu.notes(uid,title,link) values(jid,'Вас назначили членом жюри конкурса','/competition-jury?season='||sid);
     end if;
   end if;
   if operation='jury_revoke' then
     delete from edu.contest_assignments a using edu.contest_entries x
      where a.entry=x.id and a.season=sid and a.person=jid and x.state in ('submitted','revision');
   end if;
   return jsonb_build_object('status',case when operation='jury_appoint' then 'appointed' else 'revoked' end);
 end if;
 -- All other entrants continue to use the existing, private submission/result view.
 base:=edu.contest_dispatch_v1('detail',payload);
 jury_ok:=exists(select 1 from edu.contest_jurors j where j.season=sid and j.person=me and j.active);
 offset_from:=greatest(0,least(coalesce((payload->>'offset')::integer,0),2000));
 q:=(select coalesce(jsonb_agg(item.entry_view order by item.created,item.id),'[]'::jsonb)
  from (select x.id,x.created,
    (case when edu.contest_reviewer(x,me) then edu.contest_entry_view(x,x.state='submitted' and s.published_at is null)
     else jsonb_build_object('id',x.id,'season_id',x.season,'project_id',null,
      'title',case when v.consented then x.title else 'Заявка '||upper(substr(x.id::text,1,8)) end,
      'state',x.state,'earned',x.earned,'revision',x.revision,'place',x.place,'materials','[]'::jsonb,
      'publication_consent',v.consented) end)
      ||jsonb_build_object('assigned_to_me',coalesce(edu.contest_reviewer(x,me),false),
       'can_review',coalesce(edu.contest_reviewer(x,me),false) and x.state='submitted' and s.published_at is null,
       'assignment_state',case when a.person is not null and (x.state in ('scored','rejected') or edu.contest_jury_eligible(x,a.person))
                              then 'assigned' when x.state in ('submitted','revision') then 'waiting' else 'historical' end) entry_view
    from edu.contest_entries x
    left join edu.contest_assignments a on a.entry=x.id
    cross join lateral(select coalesce(edu.project_publication_ready(x.project,null)
      and exists(select 1 from public.projects p where p.id=x.project and btrim(p.title)=x.title),false) consented) v
    where x.season=sid and (admin_ok or (jury_ok and edu.contest_reviewer(x,me)))
    order by x.created,x.id limit 100 offset offset_from) item);
 jurors:=case when admin_ok then (select coalesce(jsonb_agg(jsonb_build_object(
     'handle',p.handle,'active',j.active and edu.allowed(j.person),'assigned_count',(
          select count(*) from edu.contest_assignments a where a.season=j.season and a.person=j.person))
       order by j.appointed_at,j.person),'[]'::jsonb)
    from edu.contest_jurors j left join edu.people p on p.uid=j.person where j.season=sid) else '[]'::jsonb end;
 return base || jsonb_build_object('can_judge',jury_ok,'jury',jurors,'review_queue',q);
end $$;

revoke all on function edu.contest_jury_eligible(edu.contest_entries,uuid),
 edu.contest_assign_pending(uuid,uuid),edu.contest_assigned_review(edu.contest_entries,edu.contest_seasons,jsonb),
 public.edu_competition(text,jsonb) from public,anon,authenticated;
grant execute on function public.edu_competition(text,jsonb) to authenticated;
notify pgrst, 'reload schema';

