ALTER TABLE edu.notes ADD COLUMN dismissed boolean NOT NULL DEFAULT false;
CREATE FUNCTION public.edu_dismiss_notification(note_id bigint DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE me uuid:=auth.uid(); handled integer;
BEGIN
 IF me IS NULL OR NOT edu.allowed(me) THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
 UPDATE edu.notes SET dismissed=true,seen=true
 WHERE uid=me AND NOT dismissed AND ((note_id IS NULL AND seen) OR (note_id IS NOT NULL AND id=note_id));
 GET DIAGNOSTICS handled=ROW_COUNT;
 RETURN handled;
END $$;
REVOKE ALL ON FUNCTION public.edu_dismiss_notification(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edu_dismiss_notification(bigint) TO authenticated;

CREATE FUNCTION public.edu_admin_audit(page_offset int DEFAULT 0) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE me uuid:=auth.uid();
BEGIN
 IF me IS NULL OR NOT edu.allowed(me) OR public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'admin only' USING ERRCODE='42501'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.id DESC),'[]') FROM
  (SELECT id,edu.actor_label(actor) AS actor,case when target is not null then edu.actor_label(target) end AS target,action,reason,created
   FROM edu.audit ORDER BY id DESC LIMIT 25 OFFSET greatest(0,least(coalesce(page_offset,0),10000))) x);
END $$;
REVOKE ALL ON FUNCTION public.edu_admin_audit(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edu_admin_audit(int) TO authenticated;
CREATE FUNCTION edu.record_catalog_admin() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); row_data jsonb; summary text;
BEGIN
 IF actor IS NOT NULL AND edu.allowed(actor) AND public.is_admin() IS TRUE THEN
  row_data := CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  summary := coalesce(nullif(row_data->>'title',''),nullif(row_data->>'name',''),'Запись') || ' · #' || coalesce(row_data->>'id','?');
  INSERT INTO edu.audit(actor,action,reason) VALUES(actor,TG_TABLE_NAME||'_'||lower(TG_OP),left(summary,300));
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER qa_edu_audit_course AFTER INSERT OR UPDATE OR DELETE ON public.courses FOR EACH ROW EXECUTE FUNCTION edu.record_catalog_admin();
CREATE TRIGGER qa_edu_audit_event AFTER INSERT OR UPDATE OR DELETE ON public.events FOR EACH ROW EXECUTE FUNCTION edu.record_catalog_admin();

CREATE FUNCTION edu.notify_learning_note() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE note_title text; destination text;
BEGIN
 IF NEW.user_id IS NULL THEN RETURN NULL; END IF;
 IF TG_TABLE_NAME='completed_courses' THEN
  IF NEW.percentage < 70 THEN RETURN NULL; END IF;
  note_title := 'Курс завершён · '||left(NEW.course_name,100);
  destination := '/cabinet?course='||NEW.course_id||'#courses';
 ELSE
  SELECT title INTO note_title FROM public.achievements WHERE id=NEW.achievement_id;
  note_title := 'Новое достижение · '||coalesce(left(note_title,100),'Достижение');
  destination := '/profile?tab=achievements&achievement='||NEW.achievement_id;
 END IF;
 INSERT INTO edu.notes(uid,title,link) VALUES(NEW.user_id,note_title,destination);
 RETURN NULL;
END $$;
CREATE TRIGGER qa_edu_completed_note AFTER INSERT ON public.completed_courses FOR EACH ROW EXECUTE FUNCTION edu.notify_learning_note();
CREATE TRIGGER qa_edu_achievement_note AFTER INSERT ON public.user_achievements FOR EACH ROW EXECUTE FUNCTION edu.notify_learning_note();

DO $mig$
DECLARE original text; patched text; hit text; changes text[][] := ARRAY[
 ARRAY['select id,title,link,seen from notes where uid=me order by id desc','select id,title,link,seen,created from notes where uid=me and not dismissed order by id desc'],
 ARRAY['(select count(*) from likes where post=m.id) likes','(select count(*) from likes where post=m.id) likes, exists(select from likes where post=m.id and uid=me) liked'],
 ARRAY['end from rooms where id=scope_id)),''/chats?room=''||scope_id from roster r','end from rooms where id=scope_id)),''/chats?room=''||scope_id||''&message=''||cnt from roster r'],
 ARRAY['not seen and link=''/chats?room=''||scope_id and created<=','not seen and split_part(link,''&message='',1)=''/chats?room=''||scope_id and created<=']
];
BEGIN
 SELECT pg_get_functiondef('public.edu_api(text,jsonb)'::regprocedure) INTO original;
 patched:=original;
 FOR i IN 1..array_length(changes,1) LOOP
  hit:=changes[i][1];
  IF patched IS NULL OR (length(patched)-length(replace(patched,hit,'')))<>length(hit) THEN RAISE EXCEPTION 'Unexpected inbox/history definition at patch %',i; END IF;
  patched:=replace(patched,hit,changes[i][2]);
 END LOOP;
 EXECUTE patched;
END $mig$;
NOTIFY pgrst,'reload schema';