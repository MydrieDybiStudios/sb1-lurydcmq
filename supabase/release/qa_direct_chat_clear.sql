BEGIN;
DO $qa$
DECLARE a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); r uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); p bigint; attachment text; n int;
BEGIN
 INSERT INTO auth.users(id,aud,role,email,created_at,updated_at) VALUES
 (a,'authenticated','authenticated','edu-chat-qa-'||a||'@example.invalid',now(),now()),
 (b,'authenticated','authenticated','edu-chat-qa-'||b||'@example.invalid',now(),now()),
 (c,'authenticated','authenticated','edu-chat-qa-'||c||'@example.invalid',now(),now());
 INSERT INTO public.profiles(id,first_name,last_name) VALUES(a,'QA','A'),(b,'QA','B'),(c,'QA','C');
 INSERT INTO edu.people(uid,handle) VALUES(a,'qa_'||substr(replace(a::text,'-',''),1,16)),(b,'qa_'||substr(replace(b::text,'-',''),1,16)),(c,'qa_'||substr(replace(c::text,'-',''),1,16)) ON CONFLICT(uid) DO UPDATE SET handle=excluded.handle;
 INSERT INTO edu.rooms(id,owner_id,kind,title,pair) VALUES(r,a,'direct','QA direct','direct'||least(a,b)::text||greatest(a,b)::text),(g,a,'group','QA group',null);
 INSERT INTO edu.roster(room,uid) VALUES(r,a),(r,b),(g,a),(g,c);
 attachment:='room/'||r||'/'||a||'_'||gen_random_uuid()||'.pdf';
 INSERT INTO edu.posts(room,author,body,nonce,attachment) VALUES(r,a,'QA old 1',gen_random_uuid(),attachment) RETURNING id INTO p;
 INSERT INTO edu.posts(room,author,body,nonce) VALUES(r,b,'QA old 2',gen_random_uuid());
 INSERT INTO edu.notes(uid,title,link) VALUES(a,'QA','/chats?room='||r||'&message='||p),(b,'QA','/chats?room='||r||'&message='||p);
 PERFORM set_config('request.jwt.claim.sub',a::text,true);
 IF jsonb_array_length(public.edu_api('history',jsonb_build_object('scope',r)))<>2 OR NOT public.edu_media_access(attachment,false) THEN RAISE EXCEPTION 'initial'; END IF;
 IF public.edu_api('delete_direct',jsonb_build_object('scope',r,'action','self')) <> 'true'::jsonb THEN RAISE EXCEPTION 'self'; END IF;
 IF exists(select 1 from jsonb_array_elements(public.edu_api('rooms')) x where x->>'id'=r::text) OR jsonb_array_length(public.edu_api('history',jsonb_build_object('scope',r)))<>0 OR public.edu_media_access(attachment,false) THEN RAISE EXCEPTION 'self hide'; END IF;
 PERFORM set_config('request.jwt.claim.sub',b::text,true);
 IF NOT exists(select 1 from jsonb_array_elements(public.edu_api('rooms')) x where x->>'id'=r::text) OR jsonb_array_length(public.edu_api('history',jsonb_build_object('scope',r)))<>2 OR NOT public.edu_media_access(attachment,false) THEN RAISE EXCEPTION 'other unaffected'; END IF;
 PERFORM set_config('request.jwt.claim.sub',a::text,true);
 IF public.edu_api('reopen_direct',jsonb_build_object('scope',r)) <> 'true'::jsonb OR jsonb_array_length(public.edu_api('history',jsonb_build_object('scope',r)))<>0 THEN RAISE EXCEPTION 'reopen'; END IF;
 IF public.edu_api('send',jsonb_build_object('scope',r,'body','QA fresh','nonce',gen_random_uuid()))<>'true'::jsonb THEN RAISE EXCEPTION 'new send'; END IF;
 IF jsonb_array_length(public.edu_api('history',jsonb_build_object('scope',r)))<>1 THEN RAISE EXCEPTION 'cutoff'; END IF;
 PERFORM set_config('request.jwt.claim.sub',b::text,true);
 IF jsonb_array_length(public.edu_api('history',jsonb_build_object('scope',r)))<>3 THEN RAISE EXCEPTION 'other fresh'; END IF;
 IF public.edu_api('delete_direct',jsonb_build_object('scope',r,'action','both')) <> 'true'::jsonb THEN RAISE EXCEPTION 'both action'; END IF;
 IF jsonb_array_length(public.edu_api('history',jsonb_build_object('scope',r)))<>0 THEN RAISE EXCEPTION 'both B history'; END IF;
 IF public.edu_media_access(attachment,false) THEN RAISE EXCEPTION 'both B media'; END IF;
 PERFORM set_config('request.jwt.claim.sub',a::text,true);
 IF jsonb_array_length(public.edu_api('history',jsonb_build_object('scope',r)))<>0 OR exists(select 1 from jsonb_array_elements(public.edu_api('rooms')) x where x->>'id'=r::text) THEN RAISE EXCEPTION 'both A'; END IF;
 PERFORM set_config('request.jwt.claim.sub',c::text,true);
 BEGIN PERFORM public.edu_api('delete_direct',jsonb_build_object('scope',r,'action','both')); RAISE EXCEPTION 'outsider allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'denied' THEN RAISE; END IF; END;
 PERFORM set_config('request.jwt.claim.sub',a::text,true);
 BEGIN PERFORM public.edu_api('delete_direct',jsonb_build_object('scope',g,'action','both')); RAISE EXCEPTION 'group allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'denied' THEN RAISE; END IF; END;
 IF (select count(*) from edu.posts where room=r)<>3 OR (select count(*) from edu.roster where room=r)<>2 THEN RAISE EXCEPTION 'physical history or membership lost'; END IF;
END $qa$;
SELECT 'PASS synthetic self, both, reopen, new message, other unchanged, old attachment denied, outsider denied, group denied, storage retained' AS qa;
ROLLBACK;
