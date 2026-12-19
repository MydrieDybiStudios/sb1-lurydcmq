DO $mig$
DECLARE original text; patched text;
        old_room text:='contact.avatar,contact.handle,latest.preview';
        old_contact text:='select f.avatar_url avatar,p.handle from roster a';
        old_post text:='f.avatar_url avatar,m.body';
BEGIN
 SELECT pg_get_functiondef('public.edu_api(text,jsonb)'::regprocedure) INTO original;
 IF original IS NULL OR (length(original)-length(replace(original,old_room,'')))<>length(old_room)
 OR (length(original)-length(replace(original,old_contact,'')))<>length(old_contact)
 OR (length(original)-length(replace(original,old_post,'')))<>length(old_post) THEN
  RAISE EXCEPTION 'Unexpected chat avatar fields; no change';
 END IF;
 patched := replace(original,old_room,'contact.avatar,contact.avatar_path,contact.handle,latest.preview');
 patched := replace(patched,old_contact,$p$select f.avatar_url avatar,p.handle,
  (select o.name from storage.objects o where o.bucket_id='edu-private' and o.name='personal/'||f.id||'/avatar.webp' and public.edu_media_access(o.name,false) limit 1) as avatar_path from roster a$p$);
 patched := replace(patched,old_post,$p$f.avatar_url avatar,
  (select o.name from storage.objects o where o.bucket_id='edu-private' and o.name='personal/'||m.author||'/avatar.webp' and public.edu_media_access(o.name,false) limit 1) as avatar_path,m.body$p$);
 EXECUTE patched;
END $mig$;
NOTIFY pgrst,'reload schema';