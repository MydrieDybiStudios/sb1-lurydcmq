-- Moderation previews may download bytes only, never issue signed URLs or list files.
DO $patch$
DECLARE src text;
DECLARE needle text:='if not writing and parts[3] in (''avatar.webp'',''cover.webp'') and public.is_admin() is true and exists(';
BEGIN
 SELECT pg_get_functiondef('public.edu_media_access(text,boolean)'::regprocedure) INTO src;
 IF (length(src)-length(replace(src,needle,'')))<>length(needle) THEN
   RAISE EXCEPTION 'Unexpected moderation media policy';
 END IF;
 EXECUTE replace(src,needle,replace(needle,'if not writing and',
   'if not writing and storage.allow_only_operation(''storage.object.get_authenticated'') and'));
END $patch$;
