-- Add schedule and final assessment without touching existing defense rows.
create table edu.defense_plans (
 project uuid primary key references edu.project_defense(project) on delete cascade,
 editor uuid not null references auth.users,
 version integer not null default 1 check(version>0),
 starts timestamptz not null,
 zone text not null,
 format text not null check(format in ('in_person','remote','hybrid')),
 place text not null default '',
 rubric jsonb not null,
 score jsonb,
 earned integer,
 maximum integer not null check(maximum between 1 and 1000),
 comment text,
 graded timestamptz,
 grader uuid references auth.users,
 changed timestamptz not null default now(),
 check ((score is null and earned is null and graded is null and grader is null) or
        (score is not null and earned between 0 and maximum and earned is not null and graded is not null and grader is not null))
);
create table edu.defense_recommendations (
 project uuid not null references edu.project_defense(project) on delete cascade,
 mentor uuid not null references auth.users,
 recommendation text not null check(recommendation in ('recommend','revise')),
 reason text not null check(length(reason) between 8 and 500),
 created timestamptz not null default now(),
 primary key(project,mentor)
);
alter table edu.defense_plans enable row level security;
alter table edu.defense_recommendations enable row level security;
revoke all on edu.defense_plans,edu.defense_recommendations from public,anon,authenticated;
-- Legacy public route keeps submit+read but cannot convert mentor advice into admission.
do $migration$
declare original text:=pg_get_functiondef('public.edu_project_journal(uuid,text,text)'::regprocedure);
 anchor text:=' if next_state is not null then';
begin
 if (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 then
   raise exception 'unexpected project journal implementation; abort defense migration';
 end if;
 execute replace(original,anchor,' if next_state in (''approved'',''revision'') then raise exception ''administrator decides admission'' using errcode=''42501''; end if;'||chr(10)||anchor);
end $migration$;

create function edu.assert_defense_admin(p uuid)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare me uuid:=auth.uid(); owner_id_out uuid; st text;
begin
 if me is null or not edu.allowed(me) or public.is_admin() is not true then raise exception 'administrator required' using errcode='42501'; end if;
 select owner_id into owner_id_out from public.projects where id=p for update;
 if not found or owner_id_out=me then raise exception 'independent administrator required' using errcode='42501'; end if;
 select state into st from edu.project_defense where project=p;
 if st is distinct from 'approved' then raise exception 'project must be admitted first' using errcode='22023'; end if;
 return owner_id_out;
end $$;

create function edu.defense_signal(p uuid,who uuid,kind text,label text,details text)
returns void language plpgsql security definer set search_path=pg_catalog as $$
begin
 insert into edu.project_activity(project,kind) values(p,kind);
 insert into edu.notes(uid,title,link)
 select dst.uid,label,'/projects/'||p||'?tab=defense'
 from (select who uid union select user_id from public.project_members where project_id=p) dst
 where dst.uid<>auth.uid() and edu.allowed(dst.uid) order by dst.uid;
 insert into edu.audit(actor,target,action,reason) values(auth.uid(),who,kind,left(details,500));
end $$;

create function public.edu_defense_progress(project_id uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare me uuid:=auth.uid();
begin
 if me is null or not edu.allowed(me) or (public.is_admin() is not true and not coalesce(public.edu_project_access(project_id),false))
 then raise exception 'denied' using errcode='42501'; end if;
 return jsonb_build_object('plan',(select jsonb_build_object(
  'version',p.version,'starts',p.starts,'local_start',to_char(p.starts at time zone p.zone,'YYYY-MM-DD"T"HH24:MI'),
  'zone',p.zone,'format',p.format,'place',p.place,'rubric',p.rubric,'score',p.score,'earned',p.earned,
  'maximum',p.maximum,'comment',p.comment,'graded',p.graded)
 from edu.defense_plans p where p.project=project_id),
 'recommendations',(select coalesce(jsonb_agg(jsonb_build_object('type',r.recommendation,'reason',r.reason,
    'mentor',edu.actor_label(r.mentor),'date',r.created) order by r.created desc),'[]')
   from edu.defense_recommendations r where r.project=project_id));
end $$;

create function public.edu_defense_mentor_recommend(project_id uuid, recommendation text, reason text)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare me uuid:=auth.uid(); leader uuid; title_text text; st text; note_text text:=btrim(coalesce(reason,''));
begin
 if me is null or not edu.allowed(me) or not edu.is_mentor(me) then raise exception 'mentor required' using errcode='42501'; end if;
 select owner_id,title into leader,title_text from public.projects where id=$1 for update;
 if not found or leader=me or not exists(select from public.project_members m where m.project_id=$1 and m.user_id=me and m.role='mentor')
 then raise exception 'assigned mentor required' using errcode='42501'; end if;
 select state into st from edu.project_defense where project=$1;
 if st is distinct from 'submitted' or recommendation is null or recommendation not in ('recommend','revise') or length(note_text) not between 8 and 500
 then raise exception 'invalid recommendation' using errcode='22023'; end if;
 insert into edu.defense_recommendations(project,mentor,recommendation,reason) values($1,me,recommendation,note_text)
 on conflict(project,mentor) do update set recommendation=excluded.recommendation,reason=excluded.reason,created=now()
 where (edu.defense_recommendations.recommendation,edu.defense_recommendations.reason) is distinct from (excluded.recommendation,excluded.reason);
 if found then
   perform edu.defense_signal($1,leader,'defense_mentor_recommendation','Рекомендация наставника · '||left(title_text,140),title_text||' · '||note_text);
   insert into edu.notes(uid,title,link)
   select id,'Рекомендация по защите · '||left(title_text,140),'/admin/defenses?project='||$1
   from public.profiles where role='admin' and id not in (leader,me) and edu.allowed(id) order by id;
 end if;
 return true;
end $$;

create function public.edu_defense_schedule(project_id uuid, expected_version integer, local_start text, timezone_name text,
  meeting_format text, meeting_place text, criteria jsonb)
returns integer language plpgsql security definer set search_path=pg_catalog as $$
declare me uuid:=auth.uid(); leader uuid; local_ts timestamp; starts_at timestamptz; previous edu.defense_plans%rowtype;
  entry jsonb; t text; points integer; maximum_score integer:=0; next_version integer; title_text text;
  clean jsonb:='[]'; place_text text:=btrim(coalesce(meeting_place,''));
begin
 leader:=edu.assert_defense_admin($1);
 if local_start is null or local_start !~ '^2[0-9]{3}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$'
 or timezone_name is null or length(timezone_name)>64 or not exists(select 1 from pg_timezone_names where name=timezone_name and (name like '%/%' or name='UTC'))
 or meeting_format is null or meeting_format not in ('in_person','remote','hybrid') or length(place_text)>350
 or jsonb_typeof(criteria) is distinct from 'array' or jsonb_array_length(criteria) not between 1 and 10 or expected_version is null
 then raise exception 'invalid schedule' using errcode='22023'; end if;
 local_ts:=local_start::timestamp;
 starts_at:=local_ts at time zone timezone_name;
 if starts_at at time zone timezone_name <> local_ts
 or exists(select 1 from generate_series(-180,180) n where n<>0 and (starts_at+make_interval(mins=>n)) at time zone timezone_name=local_ts)
 then raise exception 'local time does not unambiguously exist' using errcode='22023'; end if;
 if starts_at<=now() or starts_at>now()+interval '2 years' then raise exception 'date must be within next two years' using errcode='22023'; end if;
 for entry in select value from jsonb_array_elements(criteria) loop
   t:=btrim(coalesce(entry->>'title',''));
   if jsonb_typeof(entry) is distinct from 'object' or length(t) not between 2 and 100
   or jsonb_typeof(entry->'max') is distinct from 'number' or (entry->>'max') !~ '^[1-9][0-9]{0,2}$'
   or (entry->>'max')::int>100 or exists(select 1 from jsonb_array_elements(clean) x where lower(x->>'title')=lower(t))
   then raise exception 'invalid criteria' using errcode='22023'; end if;
   points:=(entry->>'max')::integer;
   maximum_score:=maximum_score+points;
   clean:=clean||jsonb_build_array(jsonb_build_object('title',t,'max',points));
 end loop;
 select * into previous from edu.defense_plans where project=$1;
 if coalesce(previous.version,0)<>expected_version or previous.graded is not null
 then raise exception 'schedule changed, refresh' using errcode='40001'; end if;
 if previous.version is not null and (previous.starts,previous.zone,previous.format,previous.place,previous.rubric)
    is not distinct from (starts_at,timezone_name,meeting_format,place_text,clean) then return previous.version; end if;
 next_version:=coalesce(previous.version,0)+1;
 insert into edu.defense_plans(project,editor,version,starts,zone,format,place,rubric,maximum)
 values($1,me,next_version,starts_at,timezone_name,meeting_format,place_text,clean,maximum_score)
 on conflict(project) do update set editor=excluded.editor,version=excluded.version,starts=excluded.starts,zone=excluded.zone,
 format=excluded.format,place=excluded.place,rubric=excluded.rubric,maximum=excluded.maximum,changed=now();
 select title into title_text from public.projects where id=$1;
 perform edu.defense_signal($1,leader,'defense_scheduled',
   (case when expected_version=0 then 'Назначена защита' else 'Изменено расписание защиты' end)||' · '||left(title_text,140),
   title_text||' · '||local_start||' '||timezone_name);
 return next_version;
end $$;

create function public.edu_defense_assess(project_id uuid, expected_version integer, points jsonb, final_comment text)
returns integer language plpgsql security definer set search_path=pg_catalog as $$
declare me uuid:=auth.uid(); leader uuid; plan edu.defense_plans%rowtype; i int; v jsonb;
  total integer:=0; remark text:=btrim(coalesce(final_comment,'')); title_text text;
begin
 leader:=edu.assert_defense_admin($1);
 select * into plan from edu.defense_plans where project=$1;
 if not found or expected_version is null or plan.version<>expected_version or plan.graded is not null
 then raise exception 'assessment changed, refresh' using errcode='40001'; end if;
 if plan.starts>now() or length(remark) not between 8 and 1000 or jsonb_typeof(points) is distinct from 'array'
   or jsonb_array_length(points)<>jsonb_array_length(plan.rubric)
 then raise exception 'invalid assessment' using errcode='22023'; end if;
 for i in 0..jsonb_array_length(points)-1 loop
   v:=points->i;
   if jsonb_typeof(v) is distinct from 'number' or v::text !~ '^(0|[1-9][0-9]{0,2})$'
      or (v::text)::int>(plan.rubric->i->>'max')::int then raise exception 'invalid points' using errcode='22023'; end if;
   total:=total+(v::text)::int;
 end loop;
 update edu.defense_plans set score=points,earned=total,comment=remark,graded=now(),grader=me,changed=now(),version=version+1 where project=$1;
 select title into title_text from public.projects where id=$1;
 perform edu.defense_signal($1,leader,'defense_assessed','Опубликована оценка защиты · '||left(title_text,140),
   title_text||' · '||total||'/'||plan.maximum);
 return total;
end $$;

revoke all on function edu.assert_defense_admin(uuid),edu.defense_signal(uuid,uuid,text,text,text) from public,anon,authenticated;
revoke all on function public.edu_defense_progress(uuid),public.edu_defense_mentor_recommend(uuid,text,text),
 public.edu_defense_schedule(uuid,integer,text,text,text,text,jsonb),public.edu_defense_assess(uuid,integer,jsonb,text) from public,anon;
grant execute on function public.edu_defense_progress(uuid),public.edu_defense_mentor_recommend(uuid,text,text),
 public.edu_defense_schedule(uuid,integer,text,text,text,text,jsonb),public.edu_defense_assess(uuid,integer,jsonb,text) to authenticated;
