-- Additive mentoring eligibility and audited profile moderation; requires qa_consent_based_participant_profile.sql.
CREATE TABLE edu.mentor_applications (
 uid uuid PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,
 organization text NOT NULL CHECK (length(btrim(organization)) BETWEEN 3 AND 160),
 category text NOT NULL CHECK(category IN ('higher_education_student','teacher','professional')),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','declined')),
 updated_at timestamptz NOT NULL DEFAULT now(),
 reviewed_by uuid REFERENCES auth.users ON DELETE SET NULL,
 reason text CHECK(length(reason)<=300)
);
CREATE INDEX edu_mentor_pending_idx ON edu.mentor_applications(updated_at,uid) WHERE status='pending';
ALTER TABLE edu.mentor_applications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON edu.mentor_applications FROM PUBLIC,anon,authenticated;
CREATE TABLE edu.profile_inspection_access(
 actor uuid REFERENCES auth.users ON DELETE CASCADE,
 target uuid REFERENCES auth.users ON DELETE CASCADE,
 expires_at timestamptz NOT NULL,
 PRIMARY KEY(actor,target)
);
ALTER TABLE edu.profile_inspection_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON edu.profile_inspection_access FROM PUBLIC,anon,authenticated;

-- Only server-managed app metadata can be an authoritative school-student flag.
CREATE FUNCTION edu.known_school_student(subject uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT coalesce((SELECT raw_app_meta_data->>'education_status'='school_student'
  FROM auth.users WHERE id=subject),false)
$$;
CREATE FUNCTION edu.is_mentor(subject uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT edu.allowed(subject) AND NOT edu.known_school_student(subject)
   AND (EXISTS(SELECT FROM edu.mentor_applications WHERE uid=subject AND status='approved')
        OR EXISTS(SELECT FROM edu.people WHERE uid=subject AND verified='Наставник'))
$$;
REVOKE ALL ON FUNCTION edu.known_school_student(uuid),edu.is_mentor(uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.edu_mentor_application() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE me uuid:=auth.uid();
BEGIN
 IF NOT edu.allowed(me) THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object(
  'school_student',edu.known_school_student(me),'active',edu.is_mentor(me),
  'ready',exists(SELECT FROM edu.people WHERE uid=me AND handle IS NOT NULL AND invites),
  'application',(SELECT jsonb_build_object('organization',organization,'category',category,'status',status,'reason',reason)
                 FROM edu.mentor_applications WHERE uid=me));
END $$;
CREATE FUNCTION public.edu_apply_mentor(organization_name text, applicant_category text, eligibility_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE me uuid:=auth.uid(); org text:=btrim(organization_name);
BEGIN
 IF NOT edu.allowed(me) OR edu.known_school_student(me) THEN RAISE EXCEPTION 'mentoring not permitted' USING ERRCODE='42501'; END IF;
 IF eligibility_confirmed IS DISTINCT FROM true OR coalesce(length(org),0) NOT BETWEEN 3 AND 160
    OR applicant_category IS NULL OR applicant_category NOT IN ('higher_education_student','teacher','professional') THEN
   RAISE EXCEPTION 'invalid mentor application' USING ERRCODE='22023';
 END IF;
 INSERT INTO edu.mentor_applications(uid,organization,category)
 VALUES(me,org,applicant_category)
 ON CONFLICT(uid) DO UPDATE SET organization=excluded.organization,category=excluded.category,
  status='pending',updated_at=clock_timestamp(),reviewed_by=NULL,reason=NULL
 WHERE mentor_applications.status<>'approved';
 IF NOT FOUND THEN RAISE EXCEPTION 'approved mentor' USING ERRCODE='22023'; END IF;
 RETURN public.edu_mentor_application();
END $$;
CREATE FUNCTION public.edu_admin_mentor_queue(page_offset int DEFAULT 0) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE me uuid:=auth.uid();
BEGIN
 IF NOT edu.allowed(me) OR public.is_admin() IS DISTINCT FROM true THEN RAISE EXCEPTION 'admin only' USING ERRCODE='42501'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(to_jsonb(row_info) ORDER BY row_info.updated_at,row_info.id),'[]') FROM
   (SELECT a.uid id,a.organization,a.category,a.updated_at,edu.actor_label(a.uid) display,p.handle,
       a.uid=me self,edu.known_school_student(a.uid) school_student
    FROM edu.mentor_applications a LEFT JOIN edu.people p ON p.uid=a.uid
    WHERE a.status='pending' ORDER BY a.updated_at,a.uid LIMIT 25 OFFSET greatest(0,least(coalesce(page_offset,0),10000))) row_info);
END $$;
CREATE FUNCTION public.edu_admin_review_mentor(subject uuid, approved boolean, reason_text text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE me uuid:=auth.uid(); why text:=btrim(reason_text);
BEGIN
 IF NOT edu.allowed(me) OR public.is_admin() IS DISTINCT FROM true OR me=subject OR subject IS NULL THEN
   RAISE EXCEPTION 'independent admin required' USING ERRCODE='42501';
 END IF;
 IF approved IS NULL OR coalesce(length(why),0) NOT BETWEEN 8 AND 300 THEN
   RAISE EXCEPTION 'review reason required' USING ERRCODE='22023';
 END IF;
 IF approved AND (NOT edu.allowed(subject) OR edu.known_school_student(subject)) THEN
   RAISE EXCEPTION 'applicant is not eligible' USING ERRCODE='42501';
 END IF;
 UPDATE edu.mentor_applications SET status=CASE WHEN approved THEN 'approved' ELSE 'declined' END,
  reviewed_by=me,reason=why,updated_at=clock_timestamp() WHERE uid=subject AND status='pending';
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO edu.audit(actor,target,action,reason)
 VALUES(me,subject,CASE WHEN approved THEN 'mentor_approved' ELSE 'mentor_declined' END,why);
 INSERT INTO edu.notes(uid,title,link) VALUES(subject,
  CASE WHEN approved THEN 'Заявка на наставничество одобрена' ELSE 'Заявка на наставничество отклонена' END,'/mentors#mentor-application');
 RETURN true;
END $$;
CREATE FUNCTION public.edu_admin_inspect_profile(subject uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE me uuid:=auth.uid(); card jsonb;
BEGIN
 IF NOT edu.allowed(me) OR public.is_admin() IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'admin only' USING ERRCODE='42501';
 END IF;
 SELECT jsonb_build_object('name',coalesce(nullif(btrim(concat_ws(' ',f.first_name,f.last_name)),''),'Без имени'),
    'handle',p.handle,'bio',p.bio,'interests',p.interests,'verified',p.verified,
    'avatar',(SELECT name FROM storage.objects WHERE bucket_id='edu-private' AND name='personal/'||subject::text||'/avatar.webp' LIMIT 1),
    'cover',(SELECT name FROM storage.objects WHERE bucket_id='edu-private' AND name='personal/'||subject::text||'/cover.webp' LIMIT 1))
 INTO card FROM public.profiles f JOIN auth.users u ON u.id=f.id LEFT JOIN edu.people p ON p.uid=f.id
 WHERE f.id=subject AND u.deleted_at IS NULL;
 IF NOT FOUND THEN RETURN NULL; END IF;
 INSERT INTO edu.audit(actor,target,action,reason) VALUES(me,subject,'profile_inspected','Просмотр профиля для модерации');
 INSERT INTO edu.profile_inspection_access(actor,target,expires_at) VALUES(me,subject,clock_timestamp()+interval '3 minutes')
 ON CONFLICT(actor,target) DO UPDATE SET expires_at=excluded.expires_at;
 RETURN card;
END $$;

REVOKE ALL ON FUNCTION public.edu_mentor_application(),public.edu_apply_mentor(text,text,boolean),
 public.edu_admin_mentor_queue(int),public.edu_admin_review_mentor(uuid,boolean,text),public.edu_admin_inspect_profile(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.edu_mentor_application(),public.edu_apply_mentor(text,text,boolean),
 public.edu_admin_mentor_queue(int),public.edu_admin_review_mentor(uuid,boolean,text),public.edu_admin_inspect_profile(uuid) TO authenticated;

-- Fail closed if a dependency has drifted; preserve all other live sections of the existing functions.
DO $patch$
DECLARE fn text; src text; dst text; needle text; parts text[][]; i integer;
BEGIN
 fn:='public.edu_api(text,jsonb)';
 parts:=ARRAY[
 ARRAY[$q$p.verified,p.invites,p.messages,case when p.discover or p.verified='Наставник'$q$,
       $q$p.verified,edu.is_mentor(p.uid) as mentor,p.invites,p.messages,case when p.discover or edu.is_mentor(p.uid)$q$],
 ARRAY[$q$then verified='Наставник' and invites$q$,$q$then edu.is_mentor(uid) and invites$q$],
 ARRAY[$q$not exists(select from people where uid=target_id and verified='Наставник')$q$,$q$not edu.is_mentor(target_id)$q$],
 ARRAY[$q$not exists(select from people where uid=me and verified='Наставник')$q$,$q$not edu.is_mentor(me)$q$],
 ARRAY[$q$join people p on p.uid=me and p.verified='Наставник'$q$,$q$join people p on p.uid=me and edu.is_mentor(me)$q$]
 ];
 SELECT pg_get_functiondef(fn::regprocedure) INTO src;
 dst:=src;
 FOR i IN 1..array_length(parts,1) LOOP
  needle:=parts[i][1];
  IF (length(dst)-length(replace(dst,needle,'')))/length(needle) <> (CASE WHEN i=4 THEN 2 ELSE 1 END) THEN
    RAISE EXCEPTION 'unexpected mentor check % of %',i,fn;
  END IF;
  dst:=replace(dst,needle,parts[i][2]);
 END LOOP;
 EXECUTE dst;

 fn:='public.edu_project_journal(uuid,text,text)';
 SELECT pg_get_functiondef(fn::regprocedure) INTO src;
 needle:=$q$p.verified='Наставник'$q$;
 IF (length(src)-length(replace(src,needle,'')))<>2*length(needle) THEN RAISE EXCEPTION 'unexpected project review check'; END IF;
 EXECUTE replace(src,needle,'edu.is_mentor(p.uid)');

 fn:='public.edu_media_access(text,boolean)';
 SELECT pg_get_functiondef(fn::regprocedure) INTO src;
 needle:=$q$if parts[1]='personal' then$q$;
 IF (length(src)-length(replace(src,needle,'')))<>length(needle) THEN RAISE EXCEPTION 'unexpected personal media check'; END IF;
 EXECUTE replace(src,needle,needle||$q$
 if not writing and parts[3] in ('avatar.webp','cover.webp') and public.is_admin() is true and exists(
    select from edu.profile_inspection_access a where a.actor=me and a.target::text=parts[2] and a.expires_at>now()
 ) then return true; end if;
 $q$);
END $patch$;
NOTIFY pgrst,'reload schema';
