create function public.edu_admin_publish_contest_gallery(pid uuid) returns boolean
language plpgsql security definer set search_path=pg_catalog as $fn$
declare actor uuid:=auth.uid(); card record;
begin
 if actor is null or not edu.allowed(actor) or public.is_admin() is not true then raise insufficient_privilege;end if;
 select p.owner_id,p.title,d.synopsis into card from public.projects p
 join edu.project_publication_candidate c on c.project_id=p.id
 join edu.project_publication_drafts d on d.id=c.draft_id and d.project_title=p.title
 where p.id=pid for update of p;
 if not found or not edu.allowed(card.owner_id) then raise exception 'no publication version' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('edu.project.consent:'||pid::text,0));
 if not exists(select from edu.contest_gallery_grade(pid,card.owner_id)) then raise exception 'final contest score required' using errcode='22023';end if;
 if not edu.contest_safe_copy(btrim(card.title),3,150) or not edu.contest_safe_copy(card.synopsis,10,600) then raise exception 'invalid public card' using errcode='22023';end if;
 if edu.project_publication_ready(pid,card.synopsis) is not true then raise exception 'publication consent required' using errcode='42501';end if;
 insert into edu.contest_gallery(project,owner_id,title,summary) values(pid,card.owner_id,btrim(card.title),card.synopsis)
 on conflict(project) do update set owner_id=excluded.owner_id,title=excluded.title,summary=excluded.summary,published_at=clock_timestamp();
 insert into edu.audit(actor,target,action,reason) values(actor,card.owner_id,'contest_gallery_admin_published',pid::text);
 return true;
end $fn$;
revoke all on function public.edu_admin_publish_contest_gallery(uuid) from public,anon,authenticated;
grant execute on function public.edu_admin_publish_contest_gallery(uuid) to authenticated;
