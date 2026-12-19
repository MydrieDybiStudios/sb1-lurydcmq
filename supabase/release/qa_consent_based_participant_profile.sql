ALTER TABLE edu.people ADD COLUMN share_profile boolean NOT NULL DEFAULT false;
CREATE FUNCTION public.edu_person_card(person_handle text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE me uuid:=auth.uid(); target_id uuid; shared boolean; card jsonb;
BEGIN
 IF me IS NULL OR NOT edu.allowed(me) THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
 SELECT p.uid, p.share_profile OR p.uid=me,
    jsonb_build_object('handle',p.handle,'display',coalesce(nullif(trim(concat_ws(' ',f.first_name,f.last_name)),''),'@'||p.handle),
    'verified',p.verified,'messages',p.messages,'details',p.share_profile OR p.uid=me)
 INTO target_id,shared,card
 FROM edu.people p JOIN public.profiles f ON f.id=p.uid
 WHERE p.handle=lower(regexp_replace(trim(coalesce(person_handle,'')), '^@+', ''))
   AND edu.allowed(p.uid)
   AND NOT EXISTS(SELECT FROM edu.blocks bl WHERE (bl.uid,bl.target) IN ((me,p.uid),(p.uid,me)));
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF shared THEN
   card := card || (SELECT jsonb_build_object('bio',p.bio,'interests',p.interests,
      'completed',(SELECT count(*) FROM public.completed_courses c WHERE c.user_id=target_id AND c.percentage>=70),
      'awards',(SELECT count(*) FROM public.user_achievements a WHERE a.user_id=target_id),
      'avatar',(SELECT name FROM storage.objects WHERE bucket_id='edu-private' AND name='personal/'||target_id||'/avatar.webp' LIMIT 1),
      'cover',(SELECT name FROM storage.objects WHERE bucket_id='edu-private' AND name='personal/'||target_id||'/cover.webp' LIMIT 1))
      FROM edu.people p WHERE p.uid=target_id);
 END IF;
 RETURN card;
END $$;
REVOKE ALL ON FUNCTION public.edu_person_card(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edu_person_card(text) TO authenticated;

DO $mig$
DECLARE original text; patched text; hit text;
changes text[][] := ARRAY[
 ARRAY['''alerts'',alerts,''verified'',verified)', '''alerts'',alerts,''verified'',verified,''share_profile'',share_profile)'],
 ARRAY['return ''true'';'||chr(10)||' elsif op=''search'' then',
  'if jsonb_typeof(args->''share_profile'')=''boolean'' then update edu.people set share_profile=(args->>''share_profile'')::boolean where uid=me; end if;'||chr(10)||' return ''true'';'||chr(10)||' elsif op=''search'' then']
];
BEGIN
 SELECT replace(pg_get_functiondef('public.edu_api(text,jsonb)'::regprocedure),chr(13),'') INTO original;
 patched:=original;
 FOR i IN 1..array_length(changes,1) LOOP
   hit:=changes[i][1];
   IF patched IS NULL OR (length(patched)-length(replace(patched,hit,'')))<>length(hit) THEN RAISE EXCEPTION 'Unexpected profile definition %',i; END IF;
   patched:=replace(patched,hit,changes[i][2]);
 END LOOP;
 EXECUTE patched;
 SELECT pg_get_functiondef('public.edu_media_access(text,boolean)'::regprocedure) INTO original;
 hit:='return parts[2]=me::text and parts[3] in (''avatar.webp'',''cover.webp'');';
 IF original IS NULL OR (length(original)-length(replace(original,hit,'')))<>length(hit) THEN RAISE EXCEPTION 'Unexpected media policy'; END IF;
 patched:=replace(original,hit,$media$return parts[3] in ('avatar.webp','cover.webp') and
 (parts[2]=me::text or (not writing and exists(
 select from edu.people p where p.uid::text=parts[2] and p.share_profile and edu.allowed(p.uid)
 and not exists(select from edu.blocks bl where (bl.uid,bl.target) in ((me,p.uid),(p.uid,me))))));$media$);
 EXECUTE patched;
END $mig$;
NOTIFY pgrst,'reload schema';