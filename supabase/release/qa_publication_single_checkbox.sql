-- One explicit opt-in for the displayed versions, stored atomically through existing consent checks.
create function public.edu_set_project_publication_consent(project uuid, agree boolean, existing_draft uuid, publication_version text, rights_version text, description text default null)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $fn$
declare current_draft uuid; primary_status jsonb; rights_status jsonb; draft uuid;
begin
 if project is null or agree is null or auth.uid() is null then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(hashtextextended('edu.project.consent:'||project::text,0));
 primary_status:=public.edu_project_consent('publication','status',project);
 current_draft:=(primary_status->>'draft_id')::uuid;
 if current_draft is distinct from existing_draft then raise exception 'publication draft changed' using errcode='40001'; end if;
 draft:=current_draft;
 if agree then
   if description is not null then
     primary_status:=public.edu_project_consent('publication','prepare',project,null,description);
     draft:=(primary_status->>'draft_id')::uuid;
   end if;
   primary_status:=public.edu_project_consent('publication','accept',project,publication_version,null,draft);
   rights_status:=public.edu_project_consent('display_rights','accept',project,rights_version,null,draft);
   primary_status:=public.edu_project_consent('publication','status',project);
 else
   primary_status:=public.edu_project_consent('publication','withdraw',project,null,null,draft);
   rights_status:=public.edu_project_consent('display_rights','withdraw',project,null,null,draft);
 end if;
 return jsonb_build_object('publication',primary_status,'rights',rights_status);
end $fn$;
revoke all on function public.edu_set_project_publication_consent(uuid,boolean,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.edu_set_project_publication_consent(uuid,boolean,uuid,text,text,text) to authenticated;
