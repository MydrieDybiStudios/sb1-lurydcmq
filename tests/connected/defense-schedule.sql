-- Test Supabase only. Synthetic rows, then rollback. Run after qa_project_defense_schedule_assessment.sql.
begin;
do $qa$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); d uuid:=gen_random_uuid();
 m uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); v int; original_changed timestamptz;
 criteria jsonb:='[{"title":"Presentation","max":20},{"title":"Method","max":30}]';
 local_future text:=to_char((now()+interval '5 days') at time zone 'Asia/Yekaterinburg','YYYY-MM-DD"T"HH24:MI');
 info jsonb;
begin
 insert into auth.users(id,email,aud,role) values
 (a,a||'@example.invalid','authenticated','authenticated'),(b,b||'@example.invalid','authenticated','authenticated'),
 (c,c||'@example.invalid','authenticated','authenticated'),(d,d||'@example.invalid','authenticated','authenticated'),(m,m||'@example.invalid','authenticated','authenticated');
 insert into public.profiles(id,first_name,role) values(a,'QA owner','admin'),(b,'QA reviewer','admin'),(c,'QA visitor','user'),(d,'QA other reviewer','admin'),(m,'QA mentor','user')
 on conflict(id) do update set role=excluded.role;
 insert into edu.people(uid,handle,verified) values(m,'qa_'||substring(replace(m::text,'-','') from 1 for 16),'Наставник');
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.edu_create_project(p,'QA synthetic scheduling','ROLLBACK fixture');
 insert into public.project_members(project_id,user_id,role) values(p,m,'mentor');
 perform public.edu_submit_defense(p,'{}');
 select changed into original_changed from edu.project_defense where project=p;
 perform set_config('request.jwt.claim.sub',m::text,true);
 perform public.edu_defense_mentor_recommend(p,'recommend','Ready for independent review');
 perform public.edu_defense_mentor_recommend(p,'recommend','Ready for independent review');
 if (select count(*) from edu.project_activity where project=p and kind='defense_mentor_recommendation')<>1 then raise exception 'duplicate recommendation' ; end if;
 if not exists(select from edu.project_defense where project=p and state='submitted' and changed=original_changed) then raise exception 'mentor changed final status'; end if;
 begin perform public.edu_project_journal(p,'approved','Mentor must not decide'); raise exception 'mentor admission allowed'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',b::text,true);
 begin perform public.edu_defense_schedule(p,0,local_future,'Asia/Yekaterinburg','remote','',criteria); raise exception 'premature schedule'; exception when invalid_parameter_value then null; end;
 perform public.edu_defense_admin_decide(p,'approved','Approved for synthetic scheduling test');
 perform set_config('request.jwt.claim.sub',a::text,true);
 begin perform public.edu_defense_schedule(p,0,local_future,'Asia/Yekaterinburg','remote','',criteria); raise exception 'owner self schedule'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',b::text,true);
 begin perform public.edu_defense_schedule(p,0,'2027-03-14T02:30','America/New_York','remote','',criteria); raise exception 'DST missing time accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.edu_defense_schedule(p,0,'2027-11-07T01:30','America/New_York','remote','',criteria); raise exception 'DST repeated time accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.edu_defense_schedule(p,0,local_future,'not/a/zone','remote','',criteria); raise exception 'invalid zone accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.edu_defense_schedule(p,0,local_future,'Asia/Yekaterinburg','remote','','[{"title":"bad","max":101}]'); raise exception 'invalid max accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.edu_defense_schedule(p,0,local_future,'Asia/Yekaterinburg','remote','','[{"title":"same","max":3},{"title":"Same","max":4}]'); raise exception 'duplicate criteria accepted'; exception when invalid_parameter_value then null; end;
 v:=public.edu_defense_schedule(p,0,local_future,'Asia/Yekaterinburg','remote','',criteria);
 if v<>1 or not exists(select from edu.defense_plans where project=p and place='' and maximum=50 and zone='Asia/Yekaterinburg' and local_future=to_char(starts at time zone zone,'YYYY-MM-DD"T"HH24:MI')) then raise exception 'schedule error'; end if;
 if public.edu_defense_schedule(p,v,local_future,'Asia/Yekaterinburg','remote','',criteria)<>v then raise exception 'no-op modified version'; end if;
 if (select count(*) from edu.project_activity where project=p and kind='defense_scheduled')<>1 then raise exception 'duplicate schedule notice'; end if;
 if not exists(select from edu.notes where uid=a and link='/projects/'||p||'?tab=defense' and title like 'Назначена защита%') then raise exception 'owner schedule notice missing'; end if;
 perform set_config('request.jwt.claim.sub',d::text,true);
 begin perform public.edu_defense_schedule(p,0,local_future,'UTC','hybrid','',criteria); raise exception 'stale schedule allowed'; exception when serialization_failure then null; end;
 begin perform public.edu_defense_assess(p,v,'[14,23]','Before scheduled date'); raise exception 'premature grading allowed'; exception when invalid_parameter_value then null; end;
 -- Time fixture runs only in transaction and creates no real evaluation.
 update edu.defense_plans set starts=now()-interval '1 day' where project=p;
 begin perform public.edu_defense_assess(p,v,'[21,23]','Excess criteria score'); raise exception 'overmax allowed'; exception when invalid_parameter_value then null; end;
 begin perform public.edu_defense_assess(p,v,'[14]','Wrong score length'); raise exception 'missing criterion allowed'; exception when invalid_parameter_value then null; end;
 perform set_config('request.jwt.claim.sub',m::text,true);
 begin perform public.edu_defense_assess(p,v,'[14,23]','Mentor cannot assess'); raise exception 'mentor graded'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',a::text,true);
 begin perform public.edu_defense_assess(p,v,'[14,23]','Owner cannot assess'); raise exception 'owner graded'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',d::text,true);
 if public.edu_defense_assess(p,v,'[14,23]','Synthetic independent final grade')<>37 then raise exception 'wrong computed score'; end if;
 begin perform public.edu_defense_assess(p,v,'[18,25]','Retry must not change final'); raise exception 'repeated assessment allowed'; exception when serialization_failure then null; end;
 if (select count(*) from edu.project_activity where project=p and kind='defense_assessed')<>1 then raise exception 'duplicate final'; end if;
 if not exists(select from edu.notes where uid=a and link='/projects/'||p||'?tab=defense' and title like 'Опубликована оценка%') then raise exception 'owner final notice missing'; end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 info:=public.edu_defense_progress(p);
 if info#>>'{plan,earned}' is distinct from '37' or info#>>'{plan,maximum}' is distinct from '50' then raise exception 'owner cannot read grade'; end if;
 perform set_config('request.jwt.claim.sub',c::text,true);
 begin perform public.edu_defense_progress(p); raise exception 'outsider reads grade'; exception when insufficient_privilege then null; end;
end
$qa$;
rollback;
