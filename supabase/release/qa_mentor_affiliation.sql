-- Requires qa_mentor_admin_dashboard.sql. Existing approved mentors retain status.
create table edu.mentor_affiliation(
 uid uuid primary key references edu.mentor_applications(uid) on delete cascade,
 revision uuid not null default gen_random_uuid(),
 position_title text not null check(char_length(position_title) between 2 and 120),
 work_email text not null check(char_length(work_email) between 6 and 254),
 confirm_url text,
 verification_method text check(verification_method in ('official_directory','organization_confirmation','work_email_confirmation')),
 verification_note text check(char_length(verification_note) between 8 and 300),
 verifier uuid references auth.users(id) on delete set null,
 verified_at timestamptz
);
alter table edu.mentor_affiliation enable row level security;
revoke all on edu.mentor_affiliation from public,anon,authenticated;

-- Keep one implementation of the existing transactional notification and audit workflow.
alter function public.edu_admin_review_mentor(uuid,boolean,text) set schema edu;
revoke all on function edu.edu_admin_review_mentor(uuid,boolean,text), public.edu_apply_mentor(text,text,boolean)
 from public,anon,authenticated;

create function public.edu_mentor_affiliation_status() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor uuid:=auth.uid(); card jsonb; proof jsonb;
begin
 card:=public.edu_mentor_application();
 select jsonb_build_object('position_title',p.position_title,'work_email',p.work_email,
  'confirm_url',p.confirm_url,'verified',p.verified_at is not null)
 into proof from edu.mentor_affiliation p where p.uid=actor;
 return card || jsonb_build_object('affiliation',proof);
end $$;

create function public.edu_submit_mentor_affiliation(organization_name text, applicant_category text,
 eligibility_confirmed boolean, position_title text, work_email text, confirm_url text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare actor uuid:=auth.uid(); title text:=btrim($4); email text:=lower(btrim($5)); url text:=nullif(btrim(coalesce($6,'')),'');
begin
 if not edu.allowed(actor) or edu.known_school_student(actor) then
  raise exception using errcode='42501',message='mentor_application_denied';
 end if;
 if coalesce(char_length(title),0) not between 2 and 120 or title ~ '[[:cntrl:]]'
    or coalesce(char_length(email),0) not between 6 and 254
    or email !~ '^[a-z0-9_+.-]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?([.][a-z0-9]([a-z0-9-]*[a-z0-9])?)*[.][a-z]{2,63}$'
    or (url is not null and (char_length(url)>360 or url !~* '^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?([.][a-z0-9]([a-z0-9-]*[a-z0-9])?)*[.][a-z]{2,63}([/?#][^[:space:][:cntrl:]]*)?$')) then
  raise exception using errcode='22023',message='invalid_mentor_affiliation';
 end if;
 perform public.edu_apply_mentor(organization_name,applicant_category,eligibility_confirmed);
 insert into edu.mentor_affiliation(uid,position_title,work_email,confirm_url)
 values(actor,title,email,url) on conflict(uid) do update set position_title=excluded.position_title,
 work_email=excluded.work_email,confirm_url=excluded.confirm_url,revision=gen_random_uuid(),
 verification_method=null,verification_note=null,verifier=null,verified_at=null;
 return public.edu_mentor_affiliation_status();
end $$;

create function public.edu_review_mentor_affiliation(subject uuid, approved boolean, reason_text text,
 verification_method text, verification_note text, expected_revision uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare actor uuid:=auth.uid(); evidence text:=btrim($5); result boolean;
begin
 if not edu.allowed(actor) or public.is_admin() is distinct from true or actor=subject or subject is null then
  raise exception using errcode='42501',message='independent_admin_required';
 end if;
 -- Serialize reviews and resubmissions on the parent application.
 perform 1 from edu.mentor_applications a where a.uid=subject and a.status='pending' for update;
 if not found then return false; end if;
 if approved is true then
  if $4 is null or $4 not in ('official_directory','organization_confirmation','work_email_confirmation')
    or coalesce(char_length(evidence),0) not between 8 and 300 then
   raise exception using errcode='22023',message='verification_required';
  end if;
  update edu.mentor_affiliation a set verification_method=$4,verification_note=evidence,
   verifier=actor,verified_at=clock_timestamp() where a.uid=subject and a.revision=expected_revision;
  if not found then raise exception using errcode='22023',message='affiliation_resubmission_required'; end if;
 end if;
 result:=edu.edu_admin_review_mentor(subject,approved,reason_text);
 return result;
end $$;

create function public.edu_mentor_affiliation_review_details(subject uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare actor uuid:=auth.uid(); proof jsonb;
begin
 if not edu.allowed(actor) or public.is_admin() is distinct from true or actor=subject or subject is null then
  raise exception using errcode='42501',message='independent_admin_required';
 end if;
 select jsonb_build_object('position_title',p.position_title,'work_email',p.work_email,
    'confirm_url',p.confirm_url,'revision',p.revision,'method',p.verification_method,'note',p.verification_note,'verified_at',p.verified_at)
 into proof from edu.mentor_affiliation p join edu.mentor_applications a on a.uid=p.uid where p.uid=subject and a.status='pending';
 if proof is not null then
  insert into edu.audit(actor,target,action,reason) values(actor,subject,'mentor_evidence_viewed','Просмотр сведений заявки наставника');
 end if;
 return proof;
end $$;

create function public.edu_admin_review_mentor(subject uuid,approved boolean,reason_text text) returns boolean
language sql security definer set search_path=pg_catalog as $$
 select public.edu_review_mentor_affiliation(subject,approved,reason_text,null,null,null)
$$;

revoke all on function public.edu_mentor_affiliation_status(),
 public.edu_submit_mentor_affiliation(text,text,boolean,text,text,text),
 public.edu_review_mentor_affiliation(uuid,boolean,text,text,text,uuid),
 public.edu_mentor_affiliation_review_details(uuid),
 public.edu_admin_review_mentor(uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.edu_mentor_affiliation_status(),
 public.edu_submit_mentor_affiliation(text,text,boolean,text,text,text),
 public.edu_review_mentor_affiliation(uuid,boolean,text,text,text,uuid),
 public.edu_mentor_affiliation_review_details(uuid),
 public.edu_admin_review_mentor(uuid,boolean,text) to authenticated;
notify pgrst,'reload schema';

