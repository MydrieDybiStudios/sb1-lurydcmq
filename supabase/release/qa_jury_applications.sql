-- After qa_competition_jury.sql. An application is not an appointment or an admin role.
create table edu.jury_applications(
 id uuid primary key default gen_random_uuid(),
 applicant uuid not null references auth.users(id) on delete cascade,
 reason text not null check(length(reason) between 20 and 600),
 organization text not null check(length(organization) between 3 and 160),
 role_title text not null check(length(role_title) between 3 and 120),
 work_email text check(length(work_email)<=254),
 proof_url text check(length(proof_url)<=300),
 verification_method text check(verification_method in ('official_directory','work_email_confirmed','organization_confirmed')),
 verification_note text check(length(verification_note) between 12 and 500),
 verified_by uuid references auth.users(id) on delete set null,
 verified_at timestamptz,
 check(work_email is not null or proof_url is not null),
 check((state='approved')=(verification_method is not null and verification_note is not null and verified_at is not null)),
 state text not null default 'pending' check(state in ('pending','approved','rejected','cancelled')),
 comment text check(length(comment)<=500),
 reviewer uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default clock_timestamp(),
 decided_at timestamptz,
 check((state='pending')=(decided_at is null))
);
create unique index jury_applications_one_active on edu.jury_applications(applicant) where state in ('pending','approved');
create index jury_applications_queue on edu.jury_applications(state,created_at desc,id);
alter table edu.jury_applications enable row level security;
revoke all on edu.jury_applications from public,anon,authenticated;

create function edu.jury_application_view(a edu.jury_applications, admin_details boolean default false) returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
 select case when a.id is null then null else jsonb_build_object(
  'id',a.id,'handle',(select p.handle from edu.people p where p.uid=a.applicant),
   'reason',a.reason,'organization',a.organization,'role_title',a.role_title,'work_email',a.work_email,
  'proof_url',a.proof_url,'state',a.state,'comment',a.comment,'created_at',a.created_at,'decided_at',a.decided_at,
  'verification_method',case when admin_details then a.verification_method end,
  'verification_note',case when admin_details then a.verification_note end,
  'verified_at',a.verified_at
 ) end
$$;

alter function public.edu_competition(text,jsonb) set schema edu;
alter function edu.edu_competition(text,jsonb) rename to contest_dispatch_jury;
revoke all on function edu.contest_dispatch_jury(text,jsonb) from public,anon,authenticated,service_role;

create function public.edu_competition(operation text,payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare me uuid:=auth.uid(); a edu.jury_applications%rowtype; remark text; decision text;
 off integer; filter_state text; org text; claimed_role text; email text; proof text; method text; evidence text;
 appoint_target uuid; season_target uuid; appoint_handle text;
begin
 -- The historical dispatcher has an obsolete boolean validation sentinel for private submissions.
 -- It is not a consent receipt and never participates in the separate publication checks.
 if operation='submit' and jsonb_typeof(payload)='object' then
   return edu.contest_dispatch_jury(operation,jsonb_set(payload,'{publish_consent}','true'::jsonb,true));
 end if;
 -- An active historical appointment remains valid, but new access needs a reviewed proof.
 if operation='jury_appoint' and jsonb_typeof(payload)='object' then
   if me is null or not edu.allowed(me) or public.is_admin() is not true
   then raise exception 'administrator required' using errcode='42501'; end if;
   season_target:=(payload->>'season_id')::uuid;
   appoint_handle:=lower(btrim(coalesce(payload->>'handle','')));
   if appoint_handle ~ '^@' then appoint_handle:=substr(appoint_handle,2); end if;
   select p.uid into appoint_target from edu.people p where p.handle=appoint_handle;
   if not found or (not exists(select 1 from edu.jury_applications ar where ar.applicant=appoint_target
        and ar.state='approved' and ar.verified_by is not null and ar.verified_at is not null)
      and not exists(select 1 from edu.contest_jurors j where j.season=season_target and j.person=appoint_target and j.active))
   then raise exception 'verified jury application required before new appointment' using errcode='42501'; end if;
   return edu.contest_dispatch_jury(operation,payload);
 end if;
 if operation not in ('jury_application','jury_apply','jury_withdraw','jury_application_queue','jury_application_review')
 then return edu.contest_dispatch_jury(operation,payload); end if;
 if me is null or not edu.allowed(me) then raise exception 'active account required' using errcode='42501'; end if;
 if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>10000
 then raise exception 'invalid payload' using errcode='22023'; end if;
 if operation='jury_application' then
   select * into a from edu.jury_applications where applicant=me order by created_at desc,id desc limit 1;
   return edu.jury_application_view(a);
 elsif operation='jury_application_queue' then
   if public.is_admin() is not true then raise exception 'administrator required' using errcode='42501'; end if;
   off:=greatest(0,least(coalesce((payload->>'offset')::integer,0),2000));
   filter_state:=nullif(payload->>'state','');
   if filter_state is not null and filter_state not in ('pending','approved','rejected','cancelled') then
    raise exception 'invalid application state' using errcode='22023';
   end if;
   return (select coalesce(jsonb_agg(edu.jury_application_view(q,true) order by case when q.state='pending' then 0 else 1 end,q.created_at desc,q.id),'[]'::jsonb)
    from (select x.* from edu.jury_applications x where (filter_state is null or x.state=filter_state)
      and (x.state<>'approved' or edu.allowed(x.applicant))
      order by case when x.state='pending' then 0 else 1 end,x.created_at desc,x.id limit 25 offset off) q);
 elsif operation='jury_application_review' then
   if public.is_admin() is not true then raise exception 'administrator required' using errcode='42501'; end if;
   decision:=payload->>'decision'; remark:=nullif(btrim(coalesce(payload->>'comment','')),'');
   method:=nullif(btrim(coalesce(payload->>'verification_method','')),'');
   evidence:=nullif(btrim(coalesce(payload->>'verification_note','')),'');
   if decision is null or decision not in ('approved','rejected')
     or (decision='rejected' and remark is null) or (remark is not null and not edu.contest_safe_copy(remark,8,500))
   then raise exception 'valid decision and comment required' using errcode='22023'; end if;
   select * into a from edu.jury_applications where id=(payload->>'application_id')::uuid for update;
   if not found or a.applicant=me then raise exception 'independent administrator required' using errcode='42501'; end if;

   if decision='approved' and (method is null or method not in ('official_directory','work_email_confirmed','organization_confirmed')
      or evidence is null or not edu.contest_safe_copy(evidence,12,500) or (method='work_email_confirmed' and a.work_email is null))
   then raise exception 'recorded verification method and evidence required' using errcode='22023'; end if;
   if decision='rejected' then method:=null; evidence:=null; end if;
   if a.state<>'pending' then
     if a.state=decision and a.comment is not distinct from remark
       and a.verification_method is not distinct from method and a.verification_note is not distinct from evidence
     then return edu.jury_application_view(a,true); end if;
     raise exception 'application no longer pending' using errcode='40001';
   end if;
   if decision='approved' and not edu.allowed(a.applicant) then raise exception 'applicant unavailable' using errcode='22023'; end if;
   update edu.jury_applications set state=decision,comment=remark,reviewer=me,decided_at=clock_timestamp(),
    verification_method=method,verification_note=evidence,
    verified_by=case when decision='approved' then me end,
    verified_at=case when decision='approved' then clock_timestamp() end
    where id=a.id returning * into a;
   insert into edu.audit(actor,target,action,reason) values(me,a.applicant,'jury_application_'||decision,method);
   if edu.allowed(a.applicant) then
     insert into edu.notes(uid,title,link) values(a.applicant,
      case when decision='approved' then 'Заявка в жюри одобрена. Назначение на конкурс оформляется отдельно.'
           else 'Заявка в жюри не одобрена' end,'/competition-jury?view=application');
   end if;
   return edu.jury_application_view(a,true);
 end if;
 -- Serialize new attempts and withdrawals by account; decisions use the same row lock.
 perform pg_advisory_xact_lock(hashtextextended('edu.jury.application:'||me,0));
 select * into a from edu.jury_applications where applicant=me order by created_at desc,id desc limit 1 for update;
 if operation='jury_withdraw' then
   if not found or a.state not in ('pending','cancelled') then raise exception 'no pending application' using errcode='22023'; end if;
   if a.state='cancelled' then return edu.jury_application_view(a); end if;
   update edu.jury_applications set state='cancelled',decided_at=clock_timestamp() where id=a.id returning * into a;
   insert into edu.audit(actor,target,action,reason) values(me,me,'jury_application_cancelled',null);
   return edu.jury_application_view(a);
 elsif operation='jury_apply' then
   remark:=btrim(payload->>'reason');
   org:=btrim(payload->>'organization');
   claimed_role:=btrim(payload->>'role_title');
   email:=nullif(btrim(coalesce(payload->>'work_email','')),'');
   proof:=nullif(btrim(coalesce(payload->>'proof_url','')),'');
   if not edu.contest_safe_copy(org,3,160) or not edu.contest_safe_copy(claimed_role,3,120)
      or (email is null and proof is null)
      or (email is not null and (length(email)>254 or email !~* '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?([.][a-z0-9]([a-z0-9-]*[a-z0-9])?)*[.][a-z]{2,63}$'))
      or (proof is not null and (length(proof)>300 or proof !~* '^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?([.][a-z0-9]([a-z0-9-]*[a-z0-9])?)*[.][a-z]{2,63}(/[a-z0-9._~/%-]*)?$'
           or proof ~* '^https://[^/]+[.](local|internal|invalid|localhost|test)(/|$)'))
   then raise exception 'organization, role and a valid work proof are required' using errcode='22023'; end if;
   if payload->'acknowledges_conflicts' is distinct from 'true'::jsonb or not edu.contest_safe_copy(remark,20,600)
   then raise exception 'reason and conflict rules acknowledgement required' using errcode='22023'; end if;
   if a.state='pending' and (a.reason,a.organization,a.role_title,a.work_email,a.proof_url) is not distinct from (remark,org,claimed_role,email,proof)
   then return edu.jury_application_view(a); end if;
   if a.state in ('pending','approved') then raise exception 'existing active application' using errcode='22023'; end if;
   if a.created_at>clock_timestamp()-interval '5 minutes' then raise exception 'retry after five minutes' using errcode='22023'; end if;
   insert into edu.jury_applications(applicant,reason,organization,role_title,work_email,proof_url)
     values(me,remark,org,claimed_role,email,proof) returning * into a;
   insert into edu.audit(actor,target,action,reason) values(me,me,'jury_application_submitted',null);
   insert into edu.notes(uid,title,link)
    select p.id,'Новая заявка в жюри','/admin/competitions?view=jury-applications'
      from public.profiles p where p.role='admin' and p.id<>me and edu.allowed(p.id);
   return edu.jury_application_view(a);
 end if;
 raise exception 'unknown operation' using errcode='22023';
end $$;

revoke all on function edu.jury_application_view(edu.jury_applications,boolean),public.edu_competition(text,jsonb) from public,anon,authenticated;
grant execute on function public.edu_competition(text,jsonb) to authenticated;
notify pgrst, 'reload schema';



