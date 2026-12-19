-- Maintenance rollback. Retain EDU data privately and block access to residual storage objects.
begin;
set local lock_timeout='4s';
select pg_advisory_xact_lock(71624301);
lock table edu.restore_profile_acl in access exclusive mode;
do $$ begin
 if exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='edu_updates')
 and exists(select from pg_publication where pubname='supabase_realtime' and not puballtables)
 then alter publication supabase_realtime drop table public.edu_updates; end if;
 if not (select had_comments from edu.publication_state) and exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='project_comments') then
   alter publication supabase_realtime drop table public.project_comments;
 end if;
 if not exists(select from public.project_members where role in ('moderator','mentor')) then
   alter table public.project_members add constraint project_members_role_check check(role in ('owner','member','viewer'));
   alter table public.project_members drop constraint edu_member_roles;
 end if;
end $$;
create policy edu_archive_private on storage.objects as restrictive for all to public
 using(bucket_id<>'edu-private') with check(bucket_id<>'edu-private');
drop trigger edu_assign on public.project_tasks;
drop trigger edu_comment on public.project_comments;
drop trigger edu_task_activity on public.project_tasks;
drop trigger edu_file_activity on public.project_files;
drop trigger edu_member_activity on public.project_members;
drop policy own_update on public.edu_updates;
drop policy edu_project_read on public.projects;
drop policy edu_project_guest on public.projects;
drop policy edu_team_read on public.project_members;
drop policy edu_team_write on public.project_members;
drop policy edu_team_change on public.project_members;
drop policy edu_team_remove on public.project_members;
drop policy edu_profile_read on public.profiles;
drop policy edu_profile_change on public.profiles;
drop policy edu_profile_create on public.profiles;
drop policy edu_comments_author on public.project_comments;
drop policy edu_comments_edit on public.project_comments;
drop policy edu_comments_remove on public.project_comments;
drop policy edu_guard_read on storage.objects;
drop policy edu_guard_insert on storage.objects;
drop policy edu_guard_update on storage.objects;
drop policy edu_guard_delete on storage.objects;
drop policy edu_media_read on storage.objects;
drop policy edu_media_put on storage.objects;
drop policy edu_project_media_remove on storage.objects;
drop policy edu_media_profile on storage.objects;
drop policy edu_private_project on public.project_comments;
drop policy edu_private_project on public.project_tasks;
drop policy edu_private_project on public.project_files;
revoke insert(id,first_name,last_name,class_num,class_range,updated_at,avatar_url),
 update(first_name,last_name,class_num,class_range,direction,updated_at) on public.profiles from authenticated;
do $$ declare r record; begin
 for r in select * from edu.restore_profile_acl loop
 execute format('grant %s on public.profiles to %s',r.privilege_type,case when r.grantee=0 then 'public' else r.grantee::regrole::text end);
 end loop;
end $$;
revoke all on public.edu_updates from authenticated,anon,public;
alter table public.edu_updates set schema edu;
alter function public.edu_reviews(text,jsonb) set schema edu;
alter function public.edu_project_journal(uuid,text,text) set schema edu;
alter function public.edu_team_role(uuid,uuid,text) set schema edu;
alter function public.edu_leave_project(uuid) set schema edu;
alter function public.edu_create_project(uuid,text,text) set schema edu;
alter function public.edu_media_access(text,boolean) set schema edu;
alter function public.edu_roster(uuid) set schema edu;
alter function public.edu_project_access(uuid,boolean) set schema edu;
alter function public.edu_moderation_log(uuid,uuid,text,text) set schema edu;
alter function public.edu_api(text,jsonb) set schema edu;
revoke all on all functions in schema edu from authenticated,anon,public,service_role;
revoke all on schema edu from authenticated,anon,public,service_role;
alter schema edu rename to edu_archive_20261214;
notify pgrst,'reload schema';
commit;
