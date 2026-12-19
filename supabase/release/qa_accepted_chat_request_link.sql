DO $mig$
DECLARE original text; patched text;
        before_room text := 'r.member_role,r.sender=me outgoing,';
        after_room text;
        before_title text := $$case action when 'accepted' then 'Приглашение принято'$$;
        after_title text := $$case action when 'accepted' then case when req.kind='direct' then 'Запрос на переписку принят' else 'Приглашение принято' end$$;
BEGIN
 SELECT pg_get_functiondef('public.edu_api(text,jsonb)'::regprocedure) INTO original;
 IF original IS NULL OR (length(original)-length(replace(original,before_room,'')))<>length(before_room)
 OR (length(original)-length(replace(original,before_title,'')))<>length(before_title) THEN
   RAISE EXCEPTION 'Unexpected EDU request definition; no change';
 END IF;
 after_room := $block$r.member_role,r.sender=me outgoing,
 case when r.status='accepted' and r.kind in ('direct','mentor','group')
   and edu.allowed(case when r.sender=me then r.recipient else r.sender end)
   and not exists(select from edu.blocks bl where (bl.uid,bl.target) in ((r.sender,r.recipient),(r.recipient,r.sender)))
 then (select rr.id from edu.rooms rr join edu.roster roster_me on roster_me.room=rr.id and roster_me.uid=me
   where (r.kind='group' and rr.id=r.scope and rr.kind in ('group','community','study'))
   or (r.kind in ('direct','mentor') and rr.kind=r.kind
     and rr.pair=r.kind||least(r.sender,r.recipient)::text||greatest(r.sender,r.recipient)::text
     and exists(select from edu.roster roster_other where roster_other.room=rr.id and roster_other.uid=case when r.sender=me then r.recipient else r.sender end))
   limit 1) end as room,$block$;
 patched := replace(replace(original,before_room,after_room),before_title,after_title);
 EXECUTE patched;
END $mig$;
NOTIFY pgrst,'reload schema';