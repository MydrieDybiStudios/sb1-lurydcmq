-- Staging release: project defense queue, selected attachments, notifications and review.
create table edu.defense_materials(
 project uuid not null references edu.project_defense(project) on delete cascade,
 file_id uuid not null,
 primary key(project,file_id)
);
alter table edu.defense_materials enable row level security;
revoke all on edu.defense_materials from public,anon,authenticated;
create index edu_defenses_pending on edu.project_defense(changed desc,project) where state='submitted';

create function edu.alert_defense_admins() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare p record;
begin
 if new.state <> 'submitted' then return null; end if;
 if tg_op='UPDATE' and old.state='submitted' then return null; end if;
 select title,owner_id into p from public.projects where id=new.project;
 insert into edu.notes(uid,title,link)
 select id,'Проект на защиту · '||left(p.title,150),'/admin/defenses?project='||new.project
 from public.profiles where role='admin' and id<>p.owner_id and edu.allowed(id) order by id;
 return null;
end $$;
create trigger edu_defense_admin_alert after insert or update of state on edu.project_defense
 for each row execute function edu.alert_defense_admins();

create function public.edu_submit_defense(project_id uuid, material_ids uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare me uuid:=auth.uid(); result jsonb; picked uuid[]:=coalesce(material_ids,'{}');
begin
 if me is null or not edu.allowed(me) then raise exception 'denied' using errcode='42501'; end if;
 perform id from public.projects where id=project_id and owner_id=me for update;
 if not found then raise exception 'denied' using errcode='42501'; end if;
 if cardinality(picked)>20 or exists (
  select 1 from unnest(picked) as f(file_id) where f.file_id is null or not exists (
    select 1 from public.project_files a where a.id=f.file_id and a.project_id=$1
      and a.file_url like 'project/'||$1||'/%'
      and array_length(string_to_array(a.file_url,'/'),1)=3
      and a.file_url~'[/][0-9a-f_-]+[.](pdf|webp)$'
  )
 ) then raise exception 'invalid materials' using errcode='22023'; end if;
 result:=public.edu_project_journal(project_id,'submitted','');
 delete from edu.defense_materials where project=project_id;
 insert into edu.defense_materials(project,file_id) select project_id,distinct_files.id
 from (select distinct unnest(picked) as id) distinct_files;
 return result;
end $$;

create function public.edu_defense_materials(project_id uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare me uuid:=auth.uid();
begin
 if me is null or not edu.allowed(me) or not coalesce(public.edu_project_access(project_id),false)
 then raise exception 'denied' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(d.file_id order by d.file_id),'[]') from edu.defense_materials d where d.project=project_id);
end $$;

create function public.edu_defense_admin_queue(selected_project uuid default null, page_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare me uuid:=auth.uid(); result jsonb;
begin
 if me is null or not edu.allowed(me) or public.is_admin() is not true then raise exception 'admin only' using errcode='42501'; end if;
 select jsonb_build_object(
  'pending',(select count(*) from edu.project_defense d join public.projects p on p.id=d.project
             where d.state='submitted' and p.owner_id<>me),
  'rows',(select coalesce(jsonb_agg(to_jsonb(q) order by q.sort,q.changed desc,q.id),'[]')
          from (select p.id,p.title,d.state,d.changed,(p.owner_id=me) as own,edu.actor_label(p.owner_id) as author,
             case when d.state='submitted' then 0 else 1 end as sort
             from edu.project_defense d join public.projects p on p.id=d.project
             where selected_project is null or p.id=selected_project
             order by sort,d.changed desc,p.id
             limit 25 offset case when selected_project is null then greatest(0,least(coalesce(page_offset,0),10000)) else 0 end) q),
  'detail',(select jsonb_build_object('id',p.id,'title',p.title,'description',p.description,'state',d.state,'note',d.note,'changed',d.changed,
             'own',(p.owner_id=me),'author',edu.actor_label(p.owner_id),'materials',(
                 select coalesce(jsonb_agg(to_jsonb(f) order by f.file_name),'[]') from (
                   select m.file_id as id,coalesce(a.file_name,'Материал удалён') as file_name,a.file_size,
                     case when (a.file_url like 'project/'||p.id||'/%' and d.state='submitted' and not (p.owner_id=me))
                       then a.file_url end as file_url
                   from edu.defense_materials m left join public.project_files a on a.id=m.file_id and a.project_id=p.id where m.project=p.id
                 ) f
             )) from edu.project_defense d join public.projects p on p.id=d.project where p.id=selected_project)
 ) into result;
 return result;
end $$;

create function public.edu_defense_admin_decide(project_id uuid, decision text, reason text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare me uuid:=auth.uid(); p record; current_state text; remark text:=btrim(coalesce(reason,''));
begin
 if me is null or not edu.allowed(me) or public.is_admin() is not true then raise exception 'admin only' using errcode='42501'; end if;
 if decision is null or decision not in ('approved','revision') or length(remark) not between 8 and 500
 then raise exception 'invalid decision' using errcode='22023'; end if;
 select owner_id,title into p from public.projects where id=project_id for update;
 if not found or p.owner_id=me then raise exception 'independent reviewer required' using errcode='42501'; end if;
 select state into current_state from edu.project_defense where project=project_id;
 if current_state is distinct from 'submitted' then raise exception 'request already reviewed' using errcode='40001'; end if;
 update edu.project_defense set state=decision,note=remark,changed=now() where project=project_id;
 insert into edu.project_activity(project,kind) values(project_id,decision);
 insert into edu.notes(uid,title,link) values(p.owner_id,
   (case decision when 'approved' then 'Проект допущен к защите' else 'Проект возвращён на доработку' end)||' · '||left(p.title,150),
   '/projects/'||project_id||'?tab=defense');
 insert into edu.audit(actor,target,action,reason) values(me,p.owner_id,'defense_'||decision,left(p.title,150)||' · '||remark);
 return jsonb_build_object('state',decision);
end $$;

-- A reviewer can stream exactly a selected private file while the request is pending,
-- without being made a project member or getting list/sign/write privileges.
create function edu.can_download_defense_file(object_name text)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select auth.uid() is not null and edu.allowed(auth.uid()) and public.is_admin() is true
     and storage.allow_only_operation('storage.object.get_authenticated')
     and exists(select 1 from edu.defense_materials m join edu.project_defense d on d.project=m.project
          join public.projects p on p.id=m.project
          join public.project_files f on f.project_id=m.project and f.id=m.file_id
          where d.state='submitted' and p.owner_id<>auth.uid() and f.file_url=object_name
            and object_name like 'project/'||p.id||'/%'
            and array_length(string_to_array(object_name,'/'),1)=3
            and object_name~'[/][0-9a-f_-]+[.](pdf|webp)$')
$$;
alter policy edu_guard_read on storage.objects using (
 bucket_id<>'edu-private' or public.edu_media_access(name,false) or edu.can_download_defense_file(name)
);
create policy edu_defense_review_download on storage.objects for select to authenticated
 using(bucket_id='edu-private' and edu.can_download_defense_file(name));

revoke all on function edu.alert_defense_admins() from public,anon,authenticated;
revoke all on function edu.can_download_defense_file(text) from public,anon;
grant execute on function edu.can_download_defense_file(text) to authenticated;
revoke all on function public.edu_submit_defense(uuid,uuid[]),public.edu_defense_materials(uuid),
 public.edu_defense_admin_queue(uuid,int),public.edu_defense_admin_decide(uuid,text,text) from public,anon;
grant execute on function public.edu_submit_defense(uuid,uuid[]),public.edu_defense_materials(uuid),
 public.edu_defense_admin_queue(uuid,int),public.edu_defense_admin_decide(uuid,text,text) to authenticated;