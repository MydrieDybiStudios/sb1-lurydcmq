CREATE FUNCTION public.edu_admin_set_handle(subject_id uuid, new_handle text, reason_text text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid := auth.uid(); h text := lower(regexp_replace(trim(coalesce(new_handle,'')), '^@+', '')); why text := trim(coalesce(reason_text,'')); prior text;
BEGIN
 IF actor IS NULL OR NOT edu.allowed(actor) OR public.is_admin() IS NOT TRUE THEN
  RAISE EXCEPTION 'admin only' USING ERRCODE='42501';
 END IF;
 IF subject_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p JOIN auth.users u ON u.id=p.id WHERE p.id=subject_id AND u.deleted_at IS NULL) THEN
  RETURN jsonb_build_object('failure','Пользователь не найден.');
 END IF;
 IF subject_id <> actor AND (EXISTS(SELECT 1 FROM public.profiles WHERE id=subject_id AND role='admin')
     OR EXISTS(SELECT 1 FROM edu.people WHERE uid=subject_id AND verified='Администратор')) THEN
  RETURN jsonb_build_object('failure','Нельзя изменить ник другого администратора.');
 END IF;
 IF h !~ '^[a-z0-9_]{3,24}$' OR h IN ('admin','administrator','support','system','root','moderator','ugra','mentor','teacher','official','security','help') THEN
  RETURN jsonb_build_object('failure','Ник должен содержать 3–24 латинские буквы, цифры или _. Некоторые имена зарезервированы.');
 END IF;
 IF length(why) NOT BETWEEN 8 AND 400 THEN RETURN jsonb_build_object('failure','Укажи причину от 8 до 400 символов.'); END IF;
 PERFORM pg_advisory_xact_lock(hashtext(subject_id::text));
 SELECT handle INTO prior FROM edu.people WHERE uid=subject_id FOR UPDATE;
 IF h IS NOT DISTINCT FROM prior THEN RETURN jsonb_build_object('handle',h); END IF;
 INSERT INTO edu.people(uid,handle,changed) VALUES(subject_id,h,now())
 ON CONFLICT (uid) DO UPDATE SET handle=excluded.handle, changed=excluded.changed;
 INSERT INTO edu.audit(actor,target,action,reason)
 VALUES(actor,subject_id,'username_changed',why || ' [' || coalesce(prior,'∅') || ' → ' || h || ']');
 RETURN jsonb_build_object('handle',h);
EXCEPTION WHEN unique_violation THEN
 RETURN jsonb_build_object('failure','Этот ник уже занят.');
END $$;
REVOKE ALL ON FUNCTION public.edu_admin_set_handle(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edu_admin_set_handle(uuid,text,text) TO authenticated;
DO $mig$
DECLARE original text; old text := 'if old.handle is not null and h is distinct from old.handle'; patched text;
BEGIN
 SELECT pg_get_functiondef('public.edu_api(text,jsonb)'::regprocedure) INTO original;
 IF original IS NULL OR (length(original)-length(replace(original,old,'')))<>length(old) THEN
  RAISE EXCEPTION 'Unexpected EDU profile definition';
 END IF;
 patched := replace(original,old,'if public.is_admin() is not true and old.handle is not null and h is distinct from old.handle');
 EXECUTE patched;
END $mig$;
NOTIFY pgrst,'reload schema';