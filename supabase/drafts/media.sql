-- Staging only, after connected.sql. Verify storage policies and maximum sizes first.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('edu-private','edu-private',false,8388608,array['image/jpeg','image/webp','image/png','application/pdf']);
create function public.edu_media_access(path text,writing boolean) returns boolean language plpgsql stable security definer set search_path=pg_catalog,edu as $$
declare parts text[]:=string_to_array(path,'/');me uuid:=auth.uid();
begin
 if not edu.allowed(me) or array_length(parts,1)<>3 then return false;end if;
 if parts[1]='personal' then
 return parts[2]=me::text and parts[3] in ('avatar.webp','cover.webp');
 end if;
 if parts[1]='project' and parts[2] ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
   and parts[3] ~ '^[a-f0-9-]{36}_[a-f0-9-]{36}[.](webp|pdf)$' then
   return public.edu_project_access(parts[2]::uuid)
     and (not writing or split_part(parts[3],'_',1)=me::text);
 end if;
 if parts[1]='room' and parts[3] ~ '^[0-9a-f-]{36}_[0-9a-f-]{36}[.](webp|pdf)$' then
 return exists(select from roster where room::text=parts[2] and uid=me)
 and case when writing then split_part(parts[3],'_',1)=me::text else
 exists(select from posts p where p.room::text=parts[2] and p.attachment=path and not removed and not exists(select from blocks where uid=me and target=p.author)) end;
 end if;
 return false;
end $$;
revoke all on function public.edu_media_access(text,boolean) from public,anon;
grant execute on function public.edu_media_access(text,boolean) to authenticated;
-- Prevent permissive rules on other buckets from exposing this bucket.
create policy edu_guard_read on storage.objects as restrictive for select to public using(bucket_id<>'edu-private' or public.edu_media_access(name,false));
create policy edu_guard_insert on storage.objects as restrictive for insert to public with check(bucket_id<>'edu-private' or public.edu_media_access(name,true));
create policy edu_guard_update on storage.objects as restrictive for update to public using(bucket_id<>'edu-private' or (name like 'personal/%' and public.edu_media_access(name,true))) with check(bucket_id<>'edu-private' or (name like 'personal/%' and public.edu_media_access(name,true)));
create policy edu_guard_delete on storage.objects as restrictive for delete to public using(bucket_id<>'edu-private' or public.edu_media_access(name,true));
create policy edu_media_read on storage.objects for select to authenticated using(bucket_id='edu-private' and public.edu_media_access(name,false));
create policy edu_media_put on storage.objects for insert to authenticated with check(bucket_id='edu-private' and public.edu_media_access(name,true));
create policy edu_project_media_remove on storage.objects for delete to authenticated
  using(bucket_id='edu-private' and name like 'project/%' and public.edu_media_access(name,true));
create policy edu_media_profile on storage.objects for update to authenticated using(bucket_id='edu-private' and name like 'personal/%' and public.edu_media_access(name,true));
commit;
