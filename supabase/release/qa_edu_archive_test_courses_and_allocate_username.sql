
alter table public.courses add column archived_at timestamptz;
do $$
begin
 update public.courses set archived_at=statement_timestamp()
  where title in ('Как читать геологический разрез','Как читать показатели добычи') and archived_at is null;
 if (select count(*) from public.courses where archived_at is not null and title in ('Как читать геологический разрез','Как читать показатели добычи')) <> 2 then
   raise exception 'Expected the two named test courses';
 end if;
end $$;
drop policy catalog_read on public.courses;
create policy catalog_read on public.courses for select to anon, authenticated using (archived_at is null);
do $$
declare name text; definition text; guard text := 'c.test->>''mode'' = ''assessed''';
begin
 foreach name in array array['public.edu_assessment_questions(integer)','public.edu_assessment_submit(integer,integer,uuid,integer[])'] loop
  select pg_get_functiondef(name::regprocedure) into definition;
  if regexp_count(definition,'c[.]test[[:space:]]*->>[[:space:]]*''mode''[[:space:]]*=[[:space:]]*''assessed''') <> 1 then
   raise exception 'Unexpected assessment definition: %',name;
  end if;
  execute regexp_replace(definition,'c[.]test[[:space:]]*->>[[:space:]]*''mode''[[:space:]]*=[[:space:]]*''assessed''','c.archived_at IS NULL AND '||guard);
 end loop;
end $$;
create function edu.allocate_missing_handle(person uuid) returns void
language plpgsql security definer set search_path=pg_catalog
as $$
declare candidate text; tries integer := 0;
begin
 loop
  if exists(select 1 from edu.people p where p.uid=person and p.handle is not null) then return; end if;
  tries := tries+1;
  if tries>12 then raise exception 'Could not allocate a profile handle'; end if;
  candidate := 'user_'||left(replace(gen_random_uuid()::text,'-',''),12);
  begin
   insert into edu.people as p(uid, handle) values(person,candidate)
    on conflict(uid) do update set handle=excluded.handle where p.handle is null;
   return;
  exception when unique_violation then
   null;
  end;
 end loop;
end $$;
revoke all on function edu.allocate_missing_handle(uuid) from public,anon,authenticated;
create function edu.assign_handle_on_profile() returns trigger
language plpgsql security definer set search_path=pg_catalog
as $$ begin perform edu.allocate_missing_handle(new.id); return new; end $$;
revoke all on function edu.assign_handle_on_profile() from public,anon,authenticated;
create trigger edu_assign_handle_on_profile after insert on public.profiles
 for each row execute function edu.assign_handle_on_profile();
select edu.allocate_missing_handle(p.id) from public.profiles p join auth.users u on u.id=p.id
 left join edu.people ep on ep.uid=p.id where ep.handle is null and u.deleted_at is null;
notify pgrst,'reload schema';