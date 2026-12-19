
-- Mentor administration dashboard and approved moderation-only learning summary.
CREATE FUNCTION edu.signal_mentor_reviewers() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.status='pending' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM 'pending') AND edu.allowed(NEW.uid)
     AND NOT edu.known_school_student(NEW.uid) THEN
   INSERT INTO edu.notes(uid,title,link)
     SELECT p.id,'Новая заявка наставника','/admin/mentor-requests?application='||NEW.uid::text
     FROM public.profiles p
     WHERE p.role='admin' AND p.id<>NEW.uid AND edu.allowed(p.id);
 ELSIF TG_OP='UPDATE' AND OLD.status='pending' AND NEW.status<>'pending' THEN
   -- Refresh every reviewer's count without sending duplicate notifications.
   INSERT INTO public.edu_updates(uid) SELECT p.id FROM public.profiles p
     WHERE p.role='admin' AND p.id<>NEW.uid AND edu.allowed(p.id)
   ON CONFLICT(uid) DO UPDATE SET stamp=clock_timestamp();
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION edu.signal_mentor_reviewers() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER edu_mentor_review_signal
 AFTER INSERT OR UPDATE OF status ON edu.mentor_applications FOR EACH ROW EXECUTE FUNCTION edu.signal_mentor_reviewers();

CREATE FUNCTION public.edu_admin_mentor_pending() RETURNS integer
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE me uuid:=auth.uid();
BEGIN
 IF NOT edu.allowed(me) OR public.is_admin() IS DISTINCT FROM true THEN
   RAISE EXCEPTION 'admin only' USING ERRCODE='42501'; END IF;
 RETURN (SELECT count(*)::integer FROM edu.mentor_applications
    WHERE status='pending' AND uid<>me AND edu.allowed(uid) AND NOT edu.known_school_student(uid));
END $$;
CREATE FUNCTION public.edu_admin_mentor_requests(status_filter text DEFAULT 'pending',page_offset integer DEFAULT 0,applicant uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE me uuid:=auth.uid();
BEGIN
 IF NOT edu.allowed(me) OR public.is_admin() IS DISTINCT FROM true THEN
   RAISE EXCEPTION 'admin only' USING ERRCODE='42501'; END IF;
 IF status_filter IS NULL OR status_filter NOT IN ('pending','approved','declined') THEN
   RAISE EXCEPTION 'invalid filter' USING ERRCODE='22023'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(to_jsonb(row_info) ORDER BY row_info.updated_at DESC,row_info.id),'[]') FROM
  (SELECT a.uid id,a.organization,a.category,a.status,a.updated_at,edu.actor_label(a.uid) display,p.handle,a.reason,
       a.uid=me self,edu.known_school_student(a.uid) school_student,edu.allowed(a.uid) active_account
   FROM edu.mentor_applications a LEFT JOIN edu.people p ON p.uid=a.uid
   WHERE (applicant IS NULL AND a.status=status_filter OR applicant IS NOT NULL AND a.uid=applicant)
   ORDER BY a.updated_at DESC,a.uid LIMIT 25 OFFSET greatest(0,least(coalesce(page_offset,0),10000))) row_info);
END $$;
CREATE FUNCTION public.edu_admin_moderation_profile(subject uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE card jsonb;
BEGIN
 -- The existing narrow RPC server-checks role, writes audit and opens an authenticated download window.
 card:=public.edu_admin_inspect_profile(subject);
 IF card IS NULL THEN RETURN NULL; END IF;
 RETURN card || jsonb_build_object(
   'id',subject,
   'active_mentor',edu.is_mentor(subject),
   'achievements',(SELECT coalesce(jsonb_agg(x),'[]') FROM
      (SELECT a.id,coalesce(a.title,a.name,'Достижение') title,a.description,ua.earned_at
       FROM public.user_achievements ua JOIN public.achievements a ON a.id=ua.achievement_id
       WHERE ua.user_id=subject ORDER BY ua.earned_at DESC NULLS LAST,a.id LIMIT 100) x),
   'certificates',(SELECT coalesce(jsonb_agg(x),'[]') FROM
      (SELECT cc.course_id,cc.course_name,cc.percentage,cc.completed_at FROM public.completed_courses cc
       WHERE cc.user_id=subject AND cc.percentage>=70 ORDER BY cc.completed_at DESC NULLS LAST,cc.course_id LIMIT 100) x),
   'projects',(SELECT coalesce(jsonb_agg(x),'[]') FROM
      (SELECT p.id,p.title,CASE WHEN p.owner_id=subject THEN 'owner' ELSE pm.role END role
       FROM public.projects p LEFT JOIN public.project_members pm ON pm.project_id=p.id AND pm.user_id=subject
       WHERE p.owner_id=subject OR pm.user_id=subject ORDER BY p.title,p.id LIMIT 100) x),
   'progress',(SELECT coalesce(jsonb_agg(x),'[]') FROM
      (SELECT cp.course_id,c.title,cp.percentage,cp.updated_at FROM public.progress cp
       JOIN public.courses c ON c.id=cp.course_id WHERE cp.user_id=subject
       ORDER BY cp.updated_at DESC NULLS LAST,cp.course_id LIMIT 100) x)
 );
END $$;
REVOKE ALL ON FUNCTION public.edu_admin_mentor_pending(),public.edu_admin_mentor_requests(text,integer,uuid),public.edu_admin_moderation_profile(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.edu_admin_mentor_pending(),public.edu_admin_mentor_requests(text,integer,uuid),public.edu_admin_moderation_profile(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
