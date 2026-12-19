-- After qa_competition_jury and qa_jury_applications. Apply to staging first.
create or replace function public.edu_contest_role() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare me uuid:=auth.uid(); teacher boolean:=false; jury boolean:=false; administrator boolean:=false;
begin
 if me is null or not edu.allowed(me) then raise insufficient_privilege; end if;
 administrator:=public.is_admin() is true;
 select exists(select 1 from edu.jury_applications a where a.applicant=me and a.state='approved' and a.verified_at is not null and a.verified_by is not null)
     or exists(select 1 from edu.contest_jurors j where j.person=me and j.active) into jury;
 select exists(select 1 from public.profiles p where p.id=me and p.role='teacher') into teacher;
 if not teacher and to_regclass('edu.contest_support') is not null then
   execute 'select exists(select 1 from edu.contest_support z where z.teacher=$1)' into teacher using me;
 end if;
 return jsonb_build_object('role',case when administrator then 'admin' when jury then 'jury' when teacher then 'teacher' else 'learner' end,'teacher',teacher,'jury',jury);
end $$;
revoke all on function public.edu_contest_role() from public,anon,authenticated;
grant execute on function public.edu_contest_role() to authenticated;

create or replace function public.edu_contest_author_change(operation text,payload jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare me uuid:=auth.uid(); e edu.contest_entries%rowtype; s edu.contest_seasons%rowtype;
 rid uuid; sid uuid; pid uuid; introduction text; contact text; picked uuid[];
begin
 if me is null or not edu.allowed(me) then raise insufficient_privilege; end if;
 if operation is null or operation not in ('edit','withdraw') or jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>24000
 then raise exception 'invalid author operation' using errcode='22023'; end if;
 rid:=(payload->>'submission_id')::uuid;
 select x.season,x.project into sid,pid from edu.contest_entries x where x.id=rid and x.owner_id=me;
 if not found or pid is null then raise insufficient_privilege; end if;
 select * into s from edu.contest_seasons where id=sid for update;
 if not found then raise insufficient_privilege; end if;
 perform 1 from public.projects p where p.id=pid and p.owner_id=me for update;
 if not found then raise insufficient_privilege; end if;
 select * into e from edu.contest_entries where id=rid and season=sid and project=pid and owner_id=me for update;
 if not found then raise insufficient_privilege; end if;
 if s.published_at is not null or e.state<>'submitted' or e.reviewer is not null or e.place is not null
    or e.revision is distinct from (payload->>'expected_revision')::integer
 then raise exception 'submission already decided or changed' using errcode='40001'; end if;
 if operation='withdraw' then
   delete from edu.contest_entries where id=e.id;
   insert into edu.audit(actor,action,reason) values(me,'contest_entry_withdrawn',e.id::text);
   return jsonb_build_object('withdrawn',true);
 end if;
 introduction:=btrim(payload->>'goal');
 contact:=nullif(btrim(coalesce(payload->>'contact_url','')),'');
 if edu.contest_safe_copy(introduction,10,600) is not true
    or (contact is not null and (length(contact)>100 or contact !~* '^https://(t[.]me/[a-z0-9_]{5,32}|vk[.]com/[a-z0-9_.]{3,64})/?$'))
 then raise exception 'invalid application fields' using errcode='22023'; end if;
 if jsonb_typeof(payload->'material_ids') is distinct from 'array' or jsonb_array_length(payload->'material_ids')>20
 then raise exception 'invalid materials' using errcode='22023'; end if;
 select coalesce(array_agg(distinct f.value::uuid order by f.value::uuid),'{}') into picked
 from jsonb_array_elements_text(payload->'material_ids') f(value);
 if exists(select 1 from unnest(picked) v(fid) where v.fid is null or not exists(
   select 1 from public.project_files f where f.id=v.fid and f.project_id=pid and edu.contest_file_path(f.file_url,pid)
 )) then raise exception 'invalid materials' using errcode='22023'; end if;
 update edu.contest_entries set goal=introduction,contact_url=contact,revision=revision+1 where id=rid returning * into e;
 delete from edu.contest_materials where entry=rid;
 insert into edu.contest_materials(entry,file_id) select rid,unnest(picked);
 insert into edu.audit(actor,action,reason) values(me,'contest_entry_edited',rid::text);
 return edu.contest_entry_view(e,true);
end $$;
revoke all on function public.edu_contest_author_change(text,jsonb) from public,anon,authenticated;
grant execute on function public.edu_contest_author_change(text,jsonb) to authenticated;
