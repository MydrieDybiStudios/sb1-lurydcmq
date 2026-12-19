begin;
create table edu.project_activity(
 id bigint generated always as identity primary key,
 project uuid not null references public.projects on delete cascade,
 kind text not null,
 created timestamptz not null default now()
);
create index on edu.project_activity(project,id desc);
create table edu.project_defense(
 project uuid primary key references public.projects on delete cascade,
 state text not null check(state in ('submitted','revision','approved')),
 changed timestamptz not null default now(),
 note text not null default ''
);
alter table edu.project_activity enable row level security;
alter table edu.project_defense enable row level security;
create function edu.record_project_activity() returns trigger
language plpgsql security definer set search_path=pg_catalog,edu as $$
begin
 insert into project_activity(project,kind) values(new.project_id,tg_argv[0]);
 return new;
end $$;
create trigger edu_task_activity after insert or update of status on public.project_tasks
 for each row execute function edu.record_project_activity('task');
create trigger edu_file_activity after insert on public.project_files
 for each row execute function edu.record_project_activity('file');
create trigger edu_member_activity after insert on public.project_members
 for each row execute function edu.record_project_activity('member');
create function public.edu_project_journal(project_id uuid, next_state text default null, reason text default '')
returns jsonb language plpgsql security definer set search_path=pg_catalog,edu as $$
declare
 previous text;
 leader uuid;
begin
 if not public.edu_project_access($1) then raise exception 'project access';end if;
 if next_state is not null then
   select owner_id into leader from public.projects where id=$1 for update;
   select state into previous from project_defense where project=$1;
   if next_state='submitted' and leader=auth.uid() and (previous is null or previous='revision') then
     reason := '';
   elsif next_state in ('revision','approved') and previous='submitted' and leader<>auth.uid() and exists(
      select from public.project_members m join people p on p.uid=m.user_id
      where m.project_id=$1 and m.user_id=auth.uid() and m.role='mentor' and p.verified='Наставник'
   ) then
     if length(trim(reason)) not between 8 and 500 or reason is null then raise exception 'reason';end if;
   else
     raise exception 'transition';
   end if;
   insert into project_defense(project,state,note) values($1,next_state,trim(reason))
   on conflict(project) do update set state=excluded.state,note=excluded.note,changed=now();
   insert into project_activity(project,kind) values($1,next_state);
   insert into notes(uid,title,link) select user_id,concat(edu.actor_label(auth.uid()),' · ',case next_state when 'submitted' then 'Работа на проверке' when 'revision' then 'Нужна доработка' else 'Защита одобрена' end,' · ',(select title from public.projects where id=$1)),'/projects/'||$1||'?tab=defense'
    from public.project_members where project_members.project_id=$1 and user_id<>auth.uid() order by user_id;
 end if;
 return jsonb_build_object(
   'entries',(select coalesce(jsonb_agg(t order by t.id desc),'[]') from
     (select id,kind,created from project_activity where project=$1 order by id desc limit 40)t),
   'defense',(select to_jsonb(t) from (select state,note,changed from project_defense where project=$1)t),
   'reviewer',exists(select from public.project_members m join people p on p.uid=m.user_id
       where m.project_id=$1 and m.user_id=auth.uid() and m.role='mentor' and p.verified='Наставник')
 );
end $$;
revoke all on function public.edu_project_journal(uuid,text,text) from public,anon;
grant execute on function public.edu_project_journal(uuid,text,text) to authenticated;
commit;
