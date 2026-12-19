-- Security baseline. Keep in force when rolling back Connected Education.
begin;
set local lock_timeout='4s';
select pg_advisory_xact_lock(71624301);
do $$ begin
 if exists(select from pg_policies where schemaname='public' and tablename='courses')
 or exists(select from pg_attribute where attrelid='public.courses'::regclass and attacl is not null)
 or not exists(select from pg_proc where oid=to_regprocedure('public.is_admin()') and prosecdef and prorettype='boolean'::regtype)
 then raise exception 'Review changed catalog grants, policies or administrator function';end if;
 if not has_table_privilege('anon','public.courses','SELECT')
 or not has_table_privilege('authenticated','public.courses','SELECT') then raise exception 'Unexpected catalog grants';end if;
end $$;
-- The live definer uses an unqualified profiles relation, including when called from edu_api.
alter function public.is_admin() set search_path=pg_catalog,public,pg_temp;
revoke truncate,trigger,references on public.profiles,public.projects,public.project_tasks,
 public.project_comments,public.project_files,public.project_members,public.courses,public.events from public,anon,authenticated;
revoke insert,update,delete on public.courses,public.events from public,anon;
-- Guard profile roles even during rollback, without assigning any account a role.
create function public.guard_platform_role() returns trigger language plpgsql
 set search_path=pg_catalog as $$
begin
 if current_user in ('anon','authenticated') then
   if tg_op='INSERT' and coalesce(new.role,'') not in ('','user','student') then raise exception 'Protected account role'; end if;
   if tg_op='UPDATE' and new.role is distinct from old.role then raise exception 'Protected account role'; end if;
 end if;
 return new;
end $$;
revoke all on function public.guard_platform_role() from public,anon,authenticated;
create trigger guard_platform_role before insert or update on public.profiles for each row execute function public.guard_platform_role();
alter table public.courses enable row level security;
create policy catalog_read on public.courses for select to anon,authenticated using(true);
create policy catalog_admin on public.courses for all to authenticated using((select public.is_admin())) with check((select public.is_admin()));
-- Existing broad permissive event policies must not grant direct writes.
alter table public.events enable row level security;
do $$ declare t text;begin
 foreach t in array array['courses','events'] loop
 execute format('create policy gate_insert on public.%I as restrictive for insert to public with check((select public.is_admin()))',t);
 execute format('create policy gate_update on public.%I as restrictive for update to public using((select public.is_admin())) with check((select public.is_admin()))',t);
 execute format('create policy gate_delete on public.%I as restrictive for delete to public using((select public.is_admin()))',t);
 end loop;
end $$;
commit;
