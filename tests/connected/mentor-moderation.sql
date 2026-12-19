-- Test only on isolated ugratest. Requires the mentoring migration and the preview hardening patch.
BEGIN;

insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('11111111-a001-4001-a001-111111111111','mentor-alpha@qa.invalid','{}','{}',now(),now()),
 ('11111111-a002-4001-a002-111111111111','mentor-admin@qa.invalid','{}','{}',now(),now()),
 ('11111111-a003-4001-a003-111111111111','mentor-pupil@qa.invalid','{"education_status":"school_student"}','{}',now(),now()),
 ('11111111-a004-4001-a004-111111111111','mentor-learner@qa.invalid','{}','{}',now(),now());
insert into public.profiles(id,first_name,role) values
 ('11111111-a001-4001-a001-111111111111','QA Alpha','admin'),
 ('11111111-a002-4001-a002-111111111111','QA Admin','admin'),
 ('11111111-a003-4001-a003-111111111111','QA Pupil','user'),
 ('11111111-a004-4001-a004-111111111111','QA Learner','user')
 on conflict(id) do update set role=excluded.role,first_name=excluded.first_name;
insert into edu.people(uid,handle,verified,invites,bio,share_profile) values
 ('11111111-a001-4001-a001-111111111111','qa_mentor_alpha','Администратор',true,'',false),
 ('11111111-a002-4001-a002-111111111111','qa_mentor_admin','Администратор',true,'',false),
 ('11111111-a003-4001-a003-111111111111','qa_mentor_pupil','Наставник',true,'',false),
 ('11111111-a004-4001-a004-111111111111','qa_mentor_learner',null,true,'QA private profile text',false);
insert into storage.objects(bucket_id,name) values ('edu-private','personal/11111111-a004-4001-a004-111111111111/avatar.webp');
set local role authenticated;
DO $tests$
DECLARE a uuid:='11111111-a001-4001-a001-111111111111'; reviewer uuid:='11111111-a002-4001-a002-111111111111';
 pupil uuid:='11111111-a003-4001-a003-111111111111'; learner uuid:='11111111-a004-4001-a004-111111111111';
 path text:='personal/'||learner::text||'/avatar.webp'; card jsonb; request_id uuid;
BEGIN
  perform set_config('request.jwt.claim.sub',learner::text,true);
  begin perform public.edu_admin_inspect_profile(a); raise exception 'student opened moderation profile'; exception when insufficient_privilege then null; end;
  begin perform public.edu_admin_mentor_queue(); raise exception 'student read admin queue'; exception when insufficient_privilege then null; end;
  begin perform public.edu_admin_review_mentor(a,true,'Unauthorized'); raise exception 'student approved'; exception when insufficient_privilege then null; end;
  card:=public.edu_api('search','{"name":"qa_mentor_pupil"}');
  if card#>>'{0,mentor}' is distinct from 'false' then raise exception 'pupil was eligible'; end if;

  perform set_config('request.jwt.claim.sub',pupil::text,true);
  begin perform public.edu_apply_mentor('QA University','higher_education_student',true); raise exception 'known school pupil applied'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub',a::text,true);
  begin perform public.edu_apply_mentor('QA University','school_student',true); raise exception 'invalid category accepted'; exception when invalid_parameter_value then null; end;
  card:=public.edu_apply_mentor('QA University','higher_education_student',true);
  if card#>>'{application,status}' is distinct from 'pending' or card->>'active' is distinct from 'false' then raise exception 'wrong pending status'; end if;
  begin perform public.edu_admin_review_mentor(a,true,'Self approval'); raise exception 'self approved'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub',reviewer::text,true);
  perform set_config('storage.operation','storage.object.get_authenticated',true);
  if public.edu_media_access(path,false) then raise exception 'admin accessed private media without audit'; end if;
  card:=public.edu_admin_inspect_profile(learner);
  if card->>'bio' is distinct from 'QA private profile text' or card->>'avatar' is distinct from path or card ?| array['email','messages','completed','progress'] then raise exception 'unexpected moderation profile'; end if;
  if not public.edu_media_access(path,false) or public.edu_media_access(path,true) then raise exception 'wrong media grant'; end if;
  if public.edu_media_access('personal/'||pupil::text||'/cover.webp',false)
    or public.edu_media_access('personal/'||learner::text||'/attachment.pdf',false)
    or public.edu_media_access('project/'||learner::text||'/'||learner::text||'_'||a::text||'.pdf',false)
    or public.edu_media_access('room/'||learner::text||'/'||learner::text||'_'||a::text||'.pdf',false) then
    raise exception 'moderation media access too broad';
  end if;
  perform set_config('storage.operation','storage.object.sign',true);
  if public.edu_media_access(path,false) then raise exception 'moderation user can issue signed URL'; end if;
  perform set_config('storage.operation','storage.object.sign_many',true);
  if public.edu_media_access(path,false) then raise exception 'moderation user can issue signed URLs'; end if;
  perform set_config('storage.operation','storage.object.list',true);
  if public.edu_media_access(path,false) then raise exception 'moderation user can list media'; end if;
  perform set_config('storage.operation','storage.object.get_authenticated',true);
  if not public.edu_admin_review_mentor(a,true,'QA independent review') then raise exception 'not approved'; end if;

  perform set_config('request.jwt.claim.sub',a::text,true);
  if public.is_admin() is distinct from true or public.edu_mentor_application()->>'active' is distinct from 'true' then raise exception 'admin plus mentor not retained'; end if;
  perform set_config('request.jwt.claim.sub',learner::text,true);
  card:=public.edu_api('search','{"name":"qa_mentor_alpha"}');
  if card#>>'{0,mentor}' is distinct from 'true' or card#>>'{0,verified}' is distinct from 'Администратор' then raise exception 'wrong search info'; end if;
  card:=public.edu_api('invite','{"name":"qa_mentor_alpha","kind":"mentor"}');
  if card is distinct from 'true'::jsonb then raise exception 'mentor invitation %',card; end if;
  perform set_config('request.jwt.claim.sub',a::text,true);
  card:=public.edu_api('inbox','{}');
  select (item->>'id')::uuid into request_id from jsonb_array_elements(card->'requests') item where item->>'kind'='mentor' and item->>'handle'='qa_mentor_learner';
  if request_id is null then raise exception 'request absent'; end if;
  card:=public.edu_api('answer',jsonb_build_object('id',request_id,'action','accepted'));
  if card is distinct from 'true'::jsonb then raise exception 'request failed %',card; end if;
  if not exists(select from jsonb_array_elements(public.edu_api('rooms','{}')) item where item->>'kind'='mentor') then raise exception 'mentor chat absent'; end if;
END $tests$;
reset role;
do $$begin 
 if (select count(*) from edu.audit where action in ('mentor_approved','profile_inspected') and actor='11111111-a002-4001-a002-111111111111')<>2 then raise exception 'audit check'; end if;
end$$;

update edu.profile_inspection_access set expires_at=now()-interval '1 second'
 where actor='11111111-a002-4001-a002-111111111111';
set local role authenticated;
do $$begin
 perform set_config('request.jwt.claim.sub','11111111-a002-4001-a002-111111111111',true);
 perform set_config('storage.operation','storage.object.get_authenticated',true);
 if public.edu_media_access('personal/11111111-a004-4001-a004-111111111111/avatar.webp',false) then
   raise exception 'moderation preview did not expire';
 end if;
end$$;
reset role;

ROLLBACK;
