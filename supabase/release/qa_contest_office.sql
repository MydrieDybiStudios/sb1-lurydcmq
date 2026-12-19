-- Apply after qa_competition_jury and qa_jury_applications. Keep the original publication and scoring functions.
begin;
create table edu.contest_support(
 entry uuid primary key references edu.contest_entries on delete cascade,
 teacher uuid references auth.users on delete set null,
 recommendation text, defense_at timestamptz, format text,
 check ((defense_at is null)=(format is null))
);
create table edu.contest_drafts(
 entry uuid references edu.contest_entries on delete cascade,
 person uuid references auth.users on delete cascade,
 revision int not null, points jsonb not null, remark text not null,
 primary key(entry,person)
);
alter table edu.contest_support enable row level security;
alter table edu.contest_drafts enable row level security;
revoke all on edu.contest_support,edu.contest_drafts from public,anon,authenticated;

create function edu.on_contest_submission() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 if tg_op='UPDATE' then
   if old.state='submitted' and new.state='submitted' then
     delete from edu.contest_drafts where entry=new.id;
     return new;
   end if;
 end if;
 if new.state='submitted' then
   insert into edu.contest_support(entry) values(new.id) on conflict(entry) do update set defense_at=null,format=null;
   delete from edu.contest_drafts where entry=new.id;
   insert into edu.notes(uid,title,link)
   select p.id,'Новая заявка · '||new.title,'/admin/competitions?season='||new.season
   from public.profiles p where p.role='admin' and edu.allowed(p.id);
 end if;
 return new;
end $$;
create trigger contest_support_submit after insert or update of revision on edu.contest_entries
 for each row execute function edu.on_contest_submission();

create function public.edu_contest_office(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare me uuid:=auth.uid(); e edu.contest_entries; s edu.contest_seasons; a edu.contest_support;
 who uuid; sid uuid; entry_id uuid; msg text:=btrim(args->>'message'); at_time timestamptz; kind text:=args->>'format';
begin
 if me is null or not edu.allowed(me) then raise insufficient_privilege; end if;
 if op='teacher' then
   return (select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'goal',x.goal,'season',y.title,
     'state',x.state,'revision',x.revision,'author',coalesce('@'||p.handle,'Участник'),'deadline',y.closes_at,
     'scheduled',z.defense_at,'format',z.format,'recommendation',z.recommendation,
     'files',(select count(*) from edu.contest_materials m join public.project_files f on f.id=m.file_id and f.project_id=x.project where m.entry=x.id))
     order by coalesce(z.defense_at,y.closes_at)),'[]'::jsonb)
     from edu.contest_support z join edu.contest_entries x on x.id=z.entry join edu.contest_seasons y on y.id=x.season
     left join edu.people p on p.uid=x.owner_id where z.teacher=me and y.published_at is null and x.project is not null
     and x.state in ('submitted','revision') and not edu.contest_reviewer(x,me));
 end if;
 entry_id:=(args->>'id')::uuid;
 select season into sid from edu.contest_entries where id=entry_id;
 if not found then raise insufficient_privilege;end if;
 select * into s from edu.contest_seasons where id=sid for share;
 if not found then raise insufficient_privilege;end if;
 select * into e from edu.contest_entries where id=entry_id and season=sid for update;
 if not found or e.project is null or e.owner_id is null then raise insufficient_privilege;end if;
 select * into a from edu.contest_support where entry=e.id;
 if op='info' then
   if not (public.is_admin() or me=e.owner_id or coalesce(edu.contest_reviewer(e,me),false)) then raise insufficient_privilege;end if;
   return jsonb_build_object('scheduled',a.defense_at,'format',a.format,'required',a.entry is not null,
    'teacher',case when public.is_admin() then (select handle from edu.people where uid=a.teacher) end,
    'recommendation',case when me=e.owner_id then a.recommendation end,
    'draft',case when edu.contest_reviewer(e,me) and e.state='submitted' then
     (select jsonb_build_object('scores',points,'comment',remark) from edu.contest_drafts where entry=e.id and person=me and revision=e.revision) end);
 end if;
 if e.revision is distinct from (args->>'revision')::int or s.published_at is not null or e.state not in ('submitted','revision') then raise exception 'stale';end if;
 if op='recommend' and me=a.teacher and not edu.contest_reviewer(e,me) then
   if msg is null or length(msg) not between 5 and 800 then raise exception 'message';end if;
   update edu.contest_support set recommendation=msg where entry=e.id;
 elsif op='draft' and e.state='submitted' and edu.contest_reviewer(e,me) then
   if jsonb_typeof(args->'scores') is distinct from 'array' or jsonb_array_length(args->'scores')<>jsonb_array_length(s.rubric)
    or length(coalesce(msg,''))>600 or exists(select from jsonb_array_elements_text(args->'scores') with ordinality v(val,i)
    where val is not null and (val !~ '^[0-9]{1,4}$' or val::int>(s.rubric->(i::int-1)->>'max')::int)) then raise exception 'draft';end if;
   insert into edu.contest_drafts values(e.id,me,e.revision,args->'scores',coalesce(msg,'')) on conflict(entry,person)
   do update set revision=excluded.revision,points=excluded.points,remark=excluded.remark;
 elsif public.is_admin() and me<>e.owner_id and not(me=any(e.team)) and not exists(select from public.project_members where project_id=e.project and user_id=me) then
   if op='teacher_set' then
     if coalesce(args->>'handle','')<>'' then
       select uid into who from edu.people where handle=lower(ltrim(args->>'handle','@'));
       if who is null or not edu.allowed(who) or who=e.owner_id or who=any(e.team)
         or exists(select from edu.contest_jurors where season=e.season and person=who and active) then raise insufficient_privilege;end if;
     end if;
     insert into edu.contest_support(entry,teacher) values(e.id,who) on conflict(entry) do update set teacher=who,recommendation=null;
     if who is not null then insert into edu.notes(uid,title,link) values(who,'Подготовка к защите · '||e.title,'/competition-teacher'); end if;
   elsif op='admit' and e.state='submitted' then
     at_time:=(args->>'scheduled')::timestamptz;
     if at_time is null or not isfinite(at_time) or at_time<=now() or kind is null or kind not in ('Онлайн','Очно','Смешанный') then raise exception 'schedule';end if;
     insert into edu.contest_support(entry,defense_at,format) values(e.id,at_time,kind) on conflict(entry) do update set defense_at=at_time,format=kind;
   elsif op in ('revision','reject') and e.state='submitted' then
     if msg is null or length(msg) not between 8 and 600 or (op='revision' and now()>=s.closes_at) then raise exception 'reason or deadline';end if;
     update edu.contest_entries set state=case when op='reject' then 'rejected' else 'revision' end,comment=msg,revision=revision+1 where id=e.id;
     update edu.contest_support set defense_at=null,format=null where entry=e.id;
     delete from edu.contest_drafts where entry=e.id;
   else raise insufficient_privilege;end if;
 else raise insufficient_privilege;end if;
 insert into edu.audit(actor,target,action,reason) values(me,e.owner_id,'contest_'||op,e.id::text||' / '||e.revision);
 if op in ('recommend','admit','revision','reject') then
   insert into edu.notes(uid,title,link) values(e.owner_id,(case op when 'recommend' then 'Рекомендация педагога' when 'admit' then 'Допуск к защите' when 'revision' then 'Нужна доработка' else 'Заявка отклонена' end)||' · '||e.title,'/competitions?season='||e.season);
 end if;
 return 'true';
end $$;
create function edu.check_contest_stage() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 if new.state='scored' and old.state<>'scored' then
   if not coalesce(edu.contest_reviewer(old,auth.uid()),false) or exists(select from edu.contest_support a where a.entry=old.id
     and (a.defense_at is null or a.defense_at>now() or a.teacher=auth.uid())) then raise insufficient_privilege; end if;
 end if;
 if new.state<>'submitted' then delete from edu.contest_drafts where entry=old.id;end if;
 return new;
end $$;
create trigger contest_stage before update of state on edu.contest_entries for each row execute function edu.check_contest_stage();
revoke all on function public.edu_contest_office(text,jsonb),edu.check_contest_stage(),edu.on_contest_submission() from public,anon;
grant execute on function public.edu_contest_office(text,jsonb) to authenticated;
commit;
