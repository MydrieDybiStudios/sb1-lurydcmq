-- Read-only acceptance check for an isolated Supabase; no application data is selected.
-- "ok" means the database condition only. It never certifies API, Auth, Edge or file delivery.
with functions as (
  select to_regprocedure('public.edu_api(text,jsonb)') as rpc,
         to_regprocedure('public.edu_moderation_log(uuid,uuid,text,text)') as moderation
), core as (
  select count(*) filter (where c.relrowsecurity) = 7 as rls_ready
  from (values ('public.profiles'),('public.projects'),('public.project_members'),('public.project_tasks'),
               ('public.project_files'),('public.project_comments'),('storage.objects')) as need(name)
  left join pg_class c on c.oid = to_regclass(need.name)
), checks as (
  select 10 as sort, 'core_rls' as check_name,
    case when rls_ready then 'ok' else 'blocked' end as status,
    'RLS enabled on the seven existing relations EDU depends on' as detail from core
  union all
  select 20, 'edu_api', case when rpc is null then 'blocked'
    when has_function_privilege('authenticated',rpc,'execute') and not has_function_privilege('anon',rpc,'execute') then 'ok'
    else 'blocked' end, 'Function present and executable for authenticated, not anonymous' from functions
  union all
  select 30, 'moderation_db', case when moderation is null then 'blocked'
    when has_function_privilege('service_role',moderation,'execute')
      and not has_function_privilege('authenticated',moderation,'execute')
      and not has_function_privilege('anon',moderation,'execute') then 'ok' else 'blocked' end,
    'Audit RPC grants match the service-only contract; Edge function still needs testing' from functions
  union all
  select 40, 'realtime_publication', case when exists (
    select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='edu_updates')
    then 'ok' else 'blocked' end, 'edu_updates present in publication; delivery still needs two clients'
  union all
  select 45,'project_comments_publication',case when exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='project_comments') then 'ok' else 'blocked' end,'Project discussion insert subscription'
  union all
  select 50, 'private_bucket', case when exists (
    select from storage.buckets where id='edu-private' and public is false and file_size_limit is not null and file_size_limit between 1 and 8388608
      and allowed_mime_types @> array['application/pdf','image/webp']::text[]
      and allowed_mime_types <@ array['application/pdf','image/webp','image/jpeg','image/png']::text[])
    then 'ok' else 'blocked' end, 'Private bucket with allowed image/PDF formats and size limit'
  union all
  select 60, 'storage_rls', case when (
    select count(*) from pg_policies where schemaname='storage' and tablename='objects' and permissive='RESTRICTIVE'
      and policyname in ('edu_guard_read','edu_guard_insert','edu_guard_update','edu_guard_delete')) = 4
    then 'ok' else 'blocked' end, 'Four EDU restrictive Storage policies are present'
  union all
  select 70, 'course_catalog_rls', case
    when to_regclass('public.courses') is null then 'not_applicable'
    when (select relrowsecurity from pg_class where oid=to_regclass('public.courses')) then 'ok'
    else 'review' end, 'Catalog RLS flag only; guest reads and admin publishing require separate acceptance'  union all
  select 72,'catalog_and_event_writes',case when
    (select count(*) from pg_policies where schemaname='public' and tablename in ('courses','events')
     and permissive='RESTRICTIVE' and policyname in ('gate_insert','gate_update','gate_delete'))=6
     and not exists(select from pg_class c where c.relnamespace='public'::regnamespace and c.relname in ('courses','events')
       and (not c.relrowsecurity or has_table_privilege('anon',c.oid,'TRUNCATE,TRIGGER')
            or has_table_privilege('authenticated',c.oid,'TRUNCATE,TRIGGER')))
     then 'ok' else 'blocked' end,'Restrictive policies and non-RLS privileges; verify actual decisions separately'
  union all
  select 75,'project_roles',case when exists(select from pg_constraint where conrelid=to_regclass('public.project_members')
    and convalidated and conname='edu_member_roles') then 'ok' else 'blocked' end,'Expanded project membership role constraint'
  union all
  select 80, 'catalog_guest_write_without_rls',
    case when to_regclass('public.courses') is null then 'not_applicable'
      when (select relrowsecurity from pg_class where oid=to_regclass('public.courses')) then 'ok'
      when has_table_privilege('anon',to_regclass('public.courses'),'INSERT, UPDATE, DELETE, TRUNCATE')
        or has_any_column_privilege('anon',to_regclass('public.courses'),'INSERT, UPDATE')
        or has_table_privilege('authenticated',to_regclass('public.courses'),'INSERT, UPDATE, DELETE, TRUNCATE')
        or has_any_column_privilege('authenticated',to_regclass('public.courses'),'INSERT, UPDATE') then 'blocked'
      else 'ok' end,
    'No direct guest/member write without RLS; this does not validate policies or app admin access'
)
select check_name,status,detail from checks order by sort;

-- Runtime checks outside PostgreSQL:
-- - migration application and restart/schema cache visibility through actual API;
-- - moderate deployed, authenticated normal-user and admin behavior;
-- - Realtime delivery and private Storage upload/download using synthetic sessions;
-- - separate checksum/restore rehearsal for database, Auth and Storage objects.
