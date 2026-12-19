DO $migration$
DECLARE original text; patched text; old text; replacement text;
BEGIN
  SELECT replace(pg_get_functiondef('public.edu_api(text,jsonb)'::regprocedure),chr(13),'') INTO original;
  old := $old$ update public.profiles set first_name=trim(args->>'first_name'),last_name=trim(args->>'last_name'),class_num=(args->>'class_num')::int,class_range=args->>'class_range',updated_at=now() where id=me;
 if not found then raise exception 'missing profile'; end if;$old$;
  replacement := $new$ insert into public.profiles(id,first_name,last_name,class_num,class_range,updated_at)
 values(me,trim(args->>'first_name'),trim(args->>'last_name'),(args->>'class_num')::int,args->>'class_range',now())
 on conflict(id) do update set first_name=excluded.first_name,last_name=excluded.last_name,
   class_num=excluded.class_num,class_range=excluded.class_range,updated_at=excluded.updated_at;$new$;
  IF original is null OR position('me uuid:=auth.uid()' in original)=0 OR position('if not edu.allowed(me)' in original)=0 OR position('elsif op=''save'' then' in original)=0 OR (length(original)-length(replace(original,old,'')))<>length(old) THEN
    RAISE EXCEPTION 'Unexpected EDU definition; no change';
  END IF;
  patched := replace(original,old,replacement);
  EXECUTE patched;
END $migration$;
NOTIFY pgrst, 'reload schema';