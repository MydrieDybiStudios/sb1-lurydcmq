-- Add administrator delegation without granting direct write access to profiles.
CREATE FUNCTION public.edu_admin_accounts(search_name text, page_offset integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rows_json jsonb;
BEGIN
 IF public.is_admin() IS NOT TRUE OR NOT edu.allowed(auth.uid()) THEN
  RAISE EXCEPTION 'admin only' USING ERRCODE='42501';
 END IF;
 rows_json := public.edu_api('admin', jsonb_build_object('name', left(coalesce(search_name, ''), 70), 'offset', greatest(0, coalesce(page_offset, 0))));
 RETURN (SELECT coalesce(jsonb_agg(item.value || jsonb_build_object('admin', p.role IS NOT DISTINCT FROM 'admin') ORDER BY item.ordinality), '[]'::jsonb)
   FROM jsonb_array_elements(rows_json) WITH ORDINALITY AS item(value, ordinality)
   JOIN public.profiles p ON p.id = (item.value->>'id')::uuid);
END $$;

CREATE FUNCTION public.edu_admin_grant(subject_id uuid, reason_text text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid := auth.uid(); why text := trim(coalesce(reason_text,'')); changed uuid;
BEGIN
 IF public.is_admin() IS NOT TRUE OR NOT edu.allowed(actor) THEN
  RAISE EXCEPTION 'admin only' USING ERRCODE='42501';
 END IF;
 IF subject_id IS NULL OR subject_id = actor THEN
  RETURN jsonb_build_object('status','invalid_target');
 END IF;
 IF length(why) NOT BETWEEN 8 AND 400 THEN
  RETURN jsonb_build_object('status','invalid_reason');
 END IF;
 PERFORM 1 FROM auth.users u WHERE u.id=subject_id AND u.deleted_at IS NULL
   AND (u.banned_until IS NULL OR u.banned_until<=now()) FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','invalid_target'); END IF;
 UPDATE public.profiles SET role='admin' WHERE id=subject_id AND role IS DISTINCT FROM 'admin'
   RETURNING id INTO changed;
 IF changed IS NULL THEN
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id=subject_id AND role='admin') THEN
   RETURN jsonb_build_object('status','already_admin');
  END IF;
  RETURN jsonb_build_object('status','invalid_target');
 END IF;
 INSERT INTO edu.audit(actor,target,action,reason) VALUES(actor,subject_id,'admin_granted',why);
 RETURN jsonb_build_object('status','granted');
END $$;

REVOKE ALL ON FUNCTION public.edu_admin_accounts(text,integer), public.edu_admin_grant(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.edu_admin_accounts(text,integer), public.edu_admin_grant(uuid,text) TO authenticated;
NOTIFY pgrst, 'reload schema';
