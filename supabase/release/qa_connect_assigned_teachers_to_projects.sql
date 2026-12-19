-- An organizer's explicit teacher assignment automatically provisions the existing project mentor role.
create table edu.contest_managed_mentors(
 membership uuid primary key references public.project_members(id) on delete cascade,
 project uuid not null references public.projects(id) on delete cascade,
 teacher uuid not null references auth.users(id) on delete cascade,
 unique(project,teacher)
);
alter table edu.contest_managed_mentors enable row level security;
revoke all on edu.contest_managed_mentors from public,anon,authenticated;
create function edu.sync_contest_project_mentor(pid uuid,who uuid,add_allowed boolean,exclude_entry uuid default null)
 returns void language plpgsql security definer set search_path=pg_catalog as $f$
declare membership_id uuid; assigned boolean;
begin
 if pid is null or who is null then return;end if;
 perform pg_advisory_xact_lock(hashtextextended('edu.contest.project.mentor:'||pid||':'||who,0));
 select edu.allowed(who) and exists(
  select from edu.contest_support z join edu.contest_entries e on e.id=z.entry
  join edu.contest_seasons s on s.id=e.season join public.projects p on p.id=e.project and p.owner_id=e.owner_id
  where e.project=pid and z.teacher=who and e.id is distinct from exclude_entry
  and e.state in ('submitted','revision','scored') and s.published_at is null and p.owner_id<>who
 ) into assigned;
 if assigned and add_allowed then
   insert into public.project_members(project_id,user_id,role) values(pid,who,'mentor')
    on conflict(project_id,user_id) do nothing returning id into membership_id;
   if membership_id is not null then
    insert into edu.contest_managed_mentors values(membership_id,pid,who) on conflict do nothing;
   end if;
 elsif assigned is not true then
   delete from public.project_members m using edu.contest_managed_mentors c
    where c.project=pid and c.teacher=who and m.id=c.membership and m.role='mentor';
 end if;
end $f$;
revoke all on function edu.sync_contest_project_mentor(uuid,uuid,boolean,uuid) from public,anon,authenticated;

create function edu.on_teacher_project_membership() returns trigger
language plpgsql security definer set search_path=pg_catalog as $f$
declare p uuid; ent uuid;
begin
 ent:=case when tg_op='DELETE' then old.entry else new.entry end;
 select e.project into p from edu.contest_entries e where e.id=ent;
 if tg_op='DELETE' then
   perform edu.sync_contest_project_mentor(p,old.teacher,false,ent);return old;
 end if;
 if tg_op='UPDATE' then
   if old.teacher is not distinct from new.teacher then return new;end if;
   perform edu.sync_contest_project_mentor(p,old.teacher,false);
 end if;
 perform edu.sync_contest_project_mentor(p,new.teacher,true);
 return new;
end $f$;
revoke all on function edu.on_teacher_project_membership() from public,anon,authenticated;
create trigger contest_teacher_project_membership after insert or update of teacher or delete on edu.contest_support
 for each row execute function edu.on_teacher_project_membership();

create function edu.on_contest_mentor_entry_end() returns trigger
language plpgsql security definer set search_path=pg_catalog as $f$
declare who uuid;
begin
 select a.teacher into who from edu.contest_support a where a.entry=old.id;
 if tg_op='DELETE' then
   perform edu.sync_contest_project_mentor(old.project,who,false,old.id);return old;
 end if;
 if new.state not in ('submitted','revision','scored') or new.project is distinct from old.project then
   perform edu.sync_contest_project_mentor(old.project,who,false,old.id);
 end if;
 return new;
end $f$;
revoke all on function edu.on_contest_mentor_entry_end() from public,anon,authenticated;
create trigger contest_teacher_entry_end before delete or update of state,project on edu.contest_entries
 for each row execute function edu.on_contest_mentor_entry_end();

create function edu.on_contest_mentor_season_end() returns trigger
language plpgsql security definer set search_path=pg_catalog as $f$
declare rec record;
begin
 if old.published_at is null and new.published_at is not null then
   for rec in select distinct e.project,z.teacher from edu.contest_entries e join edu.contest_support z on z.entry=e.id
    where e.season=new.id and z.teacher is not null order by 1,2
   loop perform edu.sync_contest_project_mentor(rec.project,rec.teacher,false);end loop;
 end if;
 return new;
end $f$;
revoke all on function edu.on_contest_mentor_season_end() from public,anon,authenticated;
create trigger contest_teacher_season_end after update of published_at on edu.contest_seasons
 for each row execute function edu.on_contest_mentor_season_end();

do $backfill$
declare rec record;
begin
 for rec in select distinct e.project,z.teacher from edu.contest_support z join edu.contest_entries e on e.id=z.entry
 where z.teacher is not null and e.project is not null order by 1,2
 loop perform edu.sync_contest_project_mentor(rec.project,rec.teacher,true);end loop;
end $backfill$;
