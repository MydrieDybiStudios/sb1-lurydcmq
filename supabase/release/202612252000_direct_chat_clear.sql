-- Adds per-participant direct chat history cutoff; never erases posts, rooms, or project memberships.
-- Deploy only on ugratest after matching current function definitions.
DO $guard$
BEGIN
 IF md5(pg_get_functiondef('public.edu_api(text,jsonb)'::regprocedure)) <> '55cf886f2dddc7521a7a2f4082688959'
  OR md5(pg_get_functiondef('public.edu_media_access(text,boolean)'::regprocedure)) <> 'e030d2a8fce49e9dd4700a3beea8779a' THEN
  RAISE EXCEPTION 'Unexpected EDU function revision; abort without writing';
 END IF;
END $guard$;
ALTER TABLE edu.roster
 ADD COLUMN direct_cleared_through bigint NOT NULL DEFAULT 0 CHECK (direct_cleared_through>=0),
 ADD COLUMN direct_hidden boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION public.edu_api(op text, args jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'edu'
AS $function$
declare
 me uuid:=auth.uid(); target_id uuid; scope_id uuid:=(args->>'scope')::uuid; rid uuid;
 h text:=lower(trim(args->>'name')); old people; req requests; k text:=args->>'kind'; cnt int; result jsonb;
 mid bigint:=(args->>'post')::bigint; msg posts; label text; action text:=args->>'action'; pair_key text; direct_cutoff bigint;
begin
 if not edu.allowed(me) then raise exception 'unauthorized'; end if;
 if op in ('available','search','invite','send','create','flag','admin','delete_direct','reopen_direct') then
 insert into limits values(me,op,now(),1) on conflict(uid,kind) do update set
 n=case when limits.ts<now()-interval '1 minute' then 1 else limits.n+1 end,
 ts=case when limits.ts<now()-interval '1 minute' then now() else limits.ts end returning n into cnt;
 if cnt>(case when op in ('invite','create','flag') then 4 when op='send' then 40 else 15 end) then
 return jsonb_build_object('failure','Слишком много запросов. Повторите через минуту.'); end if;
 end if;
 if op='position' then
   if args ? 'courseId' then
     if (args->>'user')::uuid is distinct from me then raise exception 'wrong session'; end if;
     insert into lesson_position(uid,course_id,lesson) values(me,(args->>'courseId')::bigint,(args->>'index')::int)
       on conflict(uid) do update set course_id=excluded.course_id,lesson=excluded.lesson;
   end if;
   return (select jsonb_build_object('courseId',course_id,'index',lesson) from lesson_position where uid=me);
 end if;
 if op='self' then
 select jsonb_build_object('handle',coalesce(handle,''),'bio',bio,'interests',interests,'discover',discover,'messages',messages,'invites',invites,'alerts',alerts,'verified',verified,'share_profile',share_profile) into result from people where uid=me;
 return coalesce(result,'{}');
 elsif op='available' then
 return to_jsonb(not exists(select from people where handle=h and uid<>me));
 elsif op='save' then
 perform pg_advisory_xact_lock(hashtext(me::text));
 select * into old from people where uid=me for update;
 h=nullif(args->>'handle','');
 if public.is_admin() is not true and old.handle is not null and h is distinct from old.handle and (h is null or old.changed>now()-interval '30 days') then
 return jsonb_build_object('failure','Изменить имя можно через 30 дней после предыдущей смены.'); end if;
 if length(trim(args->>'first_name')) not between 1 and 70 or length(args->>'last_name')>70 then raise exception 'name'; end if;
 insert into people(uid,handle,changed,bio,interests,discover,messages,invites,alerts)
 values(me,h,case when h is distinct from old.handle then now() else old.changed end,args->>'bio',args->>'interests',(args->>'discover')::boolean,(args->>'messages')::boolean,(args->>'invites')::boolean,(args->>'alerts')::boolean)
 on conflict(uid) do update set handle=excluded.handle,changed=excluded.changed,bio=excluded.bio,interests=excluded.interests,discover=excluded.discover,messages=excluded.messages,invites=excluded.invites,alerts=excluded.alerts;
 insert into public.profiles(id,first_name,last_name,class_num,class_range,updated_at)
 values(me,trim(args->>'first_name'),trim(args->>'last_name'),(args->>'class_num')::int,args->>'class_range',now())
 on conflict(id) do update set first_name=excluded.first_name,last_name=excluded.last_name,
   class_num=excluded.class_num,class_range=excluded.class_range,updated_at=excluded.updated_at;
 if jsonb_typeof(args->'share_profile')='boolean' then update edu.people set share_profile=(args->>'share_profile')::boolean where uid=me; end if;
 return 'true';
 elsif op='search' then
 if length(h) not between 3 and 70 then return '[]';end if;
 return (select coalesce(jsonb_agg(t),'[]') from (
 select p.handle,concat_ws(' ',f.first_name,f.last_name) as display,p.verified,edu.is_mentor(p.uid) as mentor,p.invites,p.messages,case when p.discover or edu.is_mentor(p.uid) then p.interests end interests,case when p.discover then p.bio end bio
 from people p join public.profiles f on f.id=p.uid where p.uid<>me and p.handle is not null and edu.allowed(p.uid)
 and (p.handle=h or (p.discover and (strpos(p.handle,h)>0 or strpos(lower(concat_ws(' ',f.first_name,f.last_name)),h)>0)))
 and not exists(select from blocks where (uid,target) in ((me,p.uid),(p.uid,me)))
 order by (p.handle=h) desc,p.handle limit 8)t);
 elsif op='invite' then
 select uid into target_id from people where handle=h and uid<>me and edu.allowed(uid)
 and case when k='mentor' then edu.is_mentor(uid) and invites when k='direct' then messages else invites end;
 if target_id is null or exists(select from blocks where (uid,target) in ((me,target_id),(target_id,me))) or not exists(select from people where uid=me and handle is not null) then
 return jsonb_build_object('failure','Проверьте свой юзернейм и разрешения получателя.');end if;
 if k='project' then
 select title into label from public.projects where id=scope_id and (owner_id=me or exists(select from public.project_members pm where pm.project_id=scope_id and pm.user_id=me and pm.role='moderator'));
 if not found or exists(select from public.project_members where project_id=scope_id and user_id=target_id) then raise exception 'project';end if;
 elsif k='group' then
 select title into label from rooms where id=scope_id and owner_id=me and kind in ('group','study','community');
 if not found or exists(select from roster where room=scope_id and uid=target_id) then raise exception 'group';end if;
 else scope_id=null; end if;
 update requests set status='expired' where recipient=target_id and status='pending' and expires<=now();
 if exists(select from requests where sender=me and recipient=target_id and created>now()-interval '1 day' and kind=k and scope is not distinct from scope_id) then return jsonb_build_object('failure','Повторный запрос возможен через сутки.');end if;
 if args->>'role'='mentor' and k='project' and not edu.is_mentor(target_id) then raise exception 'role';end if;
 insert into requests(sender,recipient,kind,scope,member_role) values(me,target_id,k,scope_id,case when k='project' and args->>'role'='mentor' then 'mentor' else 'member' end) on conflict do nothing returning id into rid;
 if not found then return jsonb_build_object('failure','Приглашение уже отправлено.');end if;
 insert into notes(uid,title,link) values(target_id,concat(edu.actor_label(me),' · ',case k when 'direct' then 'Запрос на переписку' when 'mentor' then 'Запрос наставничества' when 'project' then concat('Приглашение в проект ',label) else concat('Приглашение в группу ',label) end),'/notifications?request='||rid);
 return 'true';
 elsif op='inbox' then
 return jsonb_build_object('unread',(select count(*) from notes where uid=me and not seen),'notes',(select coalesce(jsonb_agg(t),'[]') from (select id,title,link,seen,created from notes where uid=me and not dismissed order by id desc limit 80)t),
 'requests',(select coalesce(jsonb_agg(t),'[]') from (select r.id,r.kind,case when r.status='accepted' and r.kind='project' and exists(select from public.project_members pm where pm.project_id=r.scope and pm.user_id=me) then r.scope end project,r.member_role,r.sender=me outgoing,
 case when r.status='accepted' and r.kind in ('direct','mentor','group')
   and edu.allowed(case when r.sender=me then r.recipient else r.sender end)
   and not exists(select from edu.blocks bl where (bl.uid,bl.target) in ((r.sender,r.recipient),(r.recipient,r.sender)))
 then (select rr.id from edu.rooms rr join edu.roster roster_me on roster_me.room=rr.id and roster_me.uid=me
   where (r.kind='group' and rr.id=r.scope and rr.kind in ('group','community','study'))
   or (r.kind in ('direct','mentor') and rr.kind=r.kind
     and rr.pair=r.kind||least(r.sender,r.recipient)::text||greatest(r.sender,r.recipient)::text
     and exists(select from edu.roster roster_other where roster_other.room=rr.id and roster_other.uid=case when r.sender=me then r.recipient else r.sender end))
   limit 1) end as room,
 case when r.status='pending' and r.expires<=now() then 'expired' else r.status end status,p.handle,coalesce(pr.title,g.title) title
 from requests r join people p on p.uid=case when r.sender=me then r.recipient else r.sender end
 left join public.projects pr on r.kind='project' and pr.id=r.scope left join rooms g on r.kind='group' and g.id=r.scope
 where me in(r.sender,r.recipient) order by (r.status='pending' and r.expires>now()) desc,r.created desc limit 100)t));
 elsif op='seen' then
 update notes set seen=true where uid=me and not seen and ((args->>'project' is not null and link='/projects/'||(args->>'project')||'?tab=discussion') or args->>'id'='all' or id::text=args->>'id');return 'true';
 elsif op='answer' then
 select * into req from requests where id=(args->>'id')::uuid and status='pending' and expires>now() for update;
 if not found or action is null or not ((req.sender=me and action='revoked') or (req.recipient=me and action in ('accepted','declined'))) then raise exception 'denied';end if;
 if action='accepted' then
 if not edu.allowed(req.sender) or exists(select from blocks where (uid,target) in ((me,req.sender),(req.sender,me))) then raise exception 'blocked';end if;
 if req.kind='project' then
 perform 1 from public.projects where id=req.scope and (owner_id=req.sender or exists(select from public.project_members pm where pm.project_id=req.scope and pm.user_id=req.sender and pm.role='moderator')) for update;
 if not found then raise exception 'owner';end if;
 if req.member_role='mentor' and not edu.is_mentor(me) then raise exception 'role';end if;
 insert into public.project_members(project_id,user_id,role) values(req.scope,me,req.member_role) on conflict do nothing;
 elsif req.kind='group' then
 select id into rid from rooms where id=req.scope and owner_id=req.sender and kind in ('group','community','study') for update;
 if not found then raise exception 'owner';end if;
 insert into roster(room,uid) values(rid,me) on conflict do nothing;
 else
 if req.kind='mentor' and not edu.is_mentor(me) then raise exception 'role'; end if;
 pair_key=req.kind||least(me,req.sender)::text||greatest(me,req.sender)::text;
 insert into rooms(owner_id,kind,title,pair) values(req.sender,req.kind,'Диалог',pair_key) on conflict(pair) do update set pair=excluded.pair returning id into rid;
 insert into roster(room,uid) values(rid,me),(rid,req.sender) on conflict do nothing;
 if req.kind='direct' then update roster set direct_hidden=false where room=rid; end if;
 end if;end if;
 update requests set status=action where id=req.id;
 update notes set seen=true where uid=me and not seen and link='/notifications?request='||req.id;
 insert into notes(uid,title,link) values(case when me=req.sender then req.recipient else req.sender end,
 case action when 'accepted' then case when req.kind='direct' then 'Запрос на переписку принят' else 'Приглашение принято' end when 'declined' then 'Запрос отклонён' else 'Приглашение отозвано' end,
 case when action<>'accepted' then '/notifications' when req.kind='project' then '/projects/'||req.scope else '/chats?room='||rid end);
 return 'true';
 elsif op='flags' then
 if public.is_admin() is not true then raise exception 'admin';end if;
 return (select coalesce(jsonb_agg(t),'[]') from (select f.id,p.body,pe.handle,f.created from flags f join posts p on p.id=f.post left join people pe on pe.uid=p.author where not f.resolved order by f.id limit 50)t);
 elsif op='resolve' then
 if public.is_admin() is not true then raise exception 'admin';end if;
 update flags set resolved=true where id=(args->>'id')::bigint and not resolved;
 if not found then raise exception 'missing';end if;return 'true';
 elsif op='admin' then
 if public.is_admin() is not true then raise exception 'admin'; end if;
 return (select coalesce(jsonb_agg(t),'[]') from (select f.id,concat_ws(' ',f.first_name,f.last_name) as display,p.handle,p.verified,
 coalesce(u.banned_until>now(),false) banned,u.id=me as self
 from public.profiles f join auth.users u on u.id=f.id left join people p on p.uid=f.id
 where u.deleted_at is null and (coalesce(h,'')='' or strpos(lower(concat_ws(' ',f.first_name,f.last_name,p.handle)),h)>0)
 order by f.id limit 25 offset greatest(0,(args->>'offset')::int))t);
 elsif op='create' then
 if k not in ('group','study','community') or (k='community' and public.is_admin() is not true) then raise exception 'type';end if;
 insert into rooms(owner_id,kind,title,about,rules) values(me,k,trim(args->>'title'),left(args->>'about',500),left(args->>'rules',1000)) returning id into rid;
 insert into roster(room,uid,moderator) values(rid,me,true);return to_jsonb(rid);
 elsif op='rooms' then
 return (select coalesce(jsonb_agg(t),'[]') from (select g.id,g.kind,g.owner_id=me as owner,g.about,g.rules,r.moderator,(select body from posts where id=g.pinned_post and id>r.direct_cleared_through and not removed and not exists(select from blocks where uid=me and target=author)) pinned_text,r.muted,r.pinned,
 case when g.pair is null then g.title else (select coalesce(nullif(trim(concat_ws(' ',f.first_name,f.last_name)),''),'@'||p.handle) from roster a join people p on p.uid=a.uid join public.profiles f on f.id=a.uid where a.room=g.id and a.uid<>me limit 1) end title,
 (select count(*) from posts where room=g.id and id>greatest(r.seen,r.direct_cleared_through) and author<>me and not removed and not exists(select from blocks where uid=me and target=author)) unread,
 contact.avatar,contact.avatar_path,contact.handle,latest.preview,latest.sent,latest.last_id
 from rooms g join roster r on r.room=g.id and r.uid=me
 left join lateral (select f.avatar_url avatar,p.handle,
  (select o.name from storage.objects o where o.bucket_id='edu-private' and o.name='personal/'||f.id||'/avatar.webp' and public.edu_media_access(o.name,false) limit 1) as avatar_path from roster a join people p on p.uid=a.uid join public.profiles f on f.id=a.uid where g.pair is not null and a.room=g.id and a.uid<>me limit 1) contact on true
 left join lateral (select id last_id,created sent,coalesce(nullif(left(body,90),''),'Вложение') preview from posts where room=g.id and id>r.direct_cleared_through and not exists(select from blocks where uid=me and target=author) order by id desc limit 1) latest on true
 where not r.direct_hidden or latest.last_id is not null
 order by r.pinned desc,last_id desc nulls last,g.id)t);
 elsif op='counts' then
 return jsonb_build_object('notes',(select count(*) from notes where uid=me and not seen),'messages',
 (select count(*) from notes where uid=me and link like '/projects/%?tab=discussion' and not seen)+(select count(*) from posts p join roster r on r.room=p.room where r.uid=me and not r.muted and p.id>greatest(r.seen,r.direct_cleared_through) and p.author<>me and not p.removed and not exists(select from blocks where uid=me and target=p.author)));
 end if;
 -- Direct chats are the only conversations eligible for clearing. A room lock serializes a send and a clear.
 if op in ('delete_direct','reopen_direct','send') then
   perform 1 from rooms g where g.id=scope_id and g.kind='direct' and g.pair is not null
     and exists(select from roster rr where rr.room=g.id and rr.uid=me) for update;
   if op in ('delete_direct','reopen_direct') and not found then raise exception 'denied'; end if;
 end if;
 if op in ('delete_direct','reopen_direct') then
   if (select count(*) from roster where room=scope_id)<>2 then raise exception 'denied'; end if;
   if op='reopen_direct' then
     if exists(select from roster rr where rr.room=scope_id and rr.uid<>me and
       (not edu.allowed(rr.uid) or exists(select from blocks bl where (bl.uid,bl.target) in ((me,rr.uid),(rr.uid,me))))) then raise exception 'blocked'; end if;
     update roster set direct_hidden=false where room=scope_id and uid=me;
     insert into public.edu_updates(uid) values(me) on conflict(uid) do update set stamp=clock_timestamp();
     return 'true'::jsonb;
   end if;
   if action is null or action not in ('self','both') then raise exception 'denied'; end if;
   select coalesce(max(id),0) into direct_cutoff from posts where room=scope_id;
   update roster set direct_cleared_through=greatest(direct_cleared_through,direct_cutoff),
     direct_hidden=true,seen=greatest(seen,direct_cutoff),pinned=false
     where room=scope_id and (uid=me or action='both');
   update notes set seen=true,dismissed=true
     where split_part(link,'&message=',1)='/chats?room='||scope_id
       and uid in (select rr.uid from roster rr where rr.room=scope_id and (rr.uid=me or action='both'));
   insert into public.edu_updates(uid) select rr.uid from roster rr where rr.room=scope_id and (rr.uid=me or action='both')
     order by rr.uid on conflict(uid) do update set stamp=clock_timestamp();
   return 'true'::jsonb;
 end if;
 perform 1 from roster where room=scope_id and uid=me for share;
 if not found then raise exception 'denied'; end if;
 if op='members' then
 return (select coalesce(jsonb_agg(t),'[]') from (select p.handle,r.moderator,r.uid=me as self,g.owner_id=r.uid as owner from roster r join people p on p.uid=r.uid join rooms g on g.id=r.room where r.room=scope_id and g.pair is null)t);
 elsif op in ('promote','exclude') then
 if not exists(select from rooms where id=scope_id and owner_id=me and pair is null) then raise exception 'owner';end if;
 select uid into target_id from people where handle=h and uid<>me;
 if op='promote' then update roster set moderator=not moderator where room=scope_id and uid=target_id;
 else delete from roster where room=scope_id and uid=target_id;end if;
 if not found then raise exception 'member';end if;
 insert into public.edu_updates(uid) values(target_id) on conflict(uid) do update set stamp=clock_timestamp();
 return 'true';
 elsif op='history' then
 return (select coalesce(jsonb_agg(t order by t.id),'[]') from (select m.id,m.author=me mine,p.handle,trim(concat_ws(' ',f.first_name,f.last_name)) as display,f.avatar_url avatar,
  (select o.name from storage.objects o where o.bucket_id='edu-private' and o.name='personal/'||m.author||'/avatar.webp' and public.edu_media_access(o.name,false) limit 1) as avatar_path,m.body,m.review,m.attachment,m.created,m.edited,m.removed,m.reply,
 (select count(*) from likes where post=m.id) likes, exists(select from likes where post=m.id and uid=me) liked
 from posts m left join people p on p.uid=m.author left join public.profiles f on f.id=m.author where m.room=scope_id and m.id>(select direct_cleared_through from roster where room=scope_id and uid=me) and m.id<coalesce((args->>'before')::bigint,9223372036854775807)
 and not exists(select from blocks where uid=me and target=m.author) order by m.id desc limit 40)t);
 elsif op='read' then
 update notes set seen=true where uid=me and not seen and split_part(link,'&message=',1)='/chats?room='||scope_id and created<=(select created from posts where id=mid and room=scope_id);
 update roster set seen=greatest(seen,coalesce((select id from posts where room=scope_id and id=mid),0)) where room=scope_id and uid=me;return 'true';
 elsif op='pin' then update roster set pinned=not pinned where room=scope_id and uid=me;return 'true';
 elsif op='mute' then update roster set muted=not muted where room=scope_id and uid=me;return 'true';
 elsif op='send' then
 if exists(select from roster r join blocks b on (b.uid,b.target) in ((me,r.uid),(r.uid,me)) join rooms g on g.id=r.room where r.room=scope_id and g.pair is not null) then raise exception 'blocked';end if;
 if mid is not null and not exists(select from posts where id=mid and room=scope_id and not removed and id>(select direct_cleared_through from roster where room=scope_id and uid=me)) then raise exception 'reply';end if;
 if args->>'attachment' is not null and not (args->>'attachment' ~ ('^room/'||scope_id::text||'/'||me::text||'_[0-9a-f-]{36}[.](webp|pdf)$')) then raise exception 'attachment';end if;
 insert into posts(room,author,attachment,body,nonce,reply) values(scope_id,me,args->>'attachment',trim(args->>'body'),(args->>'nonce')::uuid,mid)
 on conflict(author,nonce) do nothing returning id into cnt;
 if not found then return 'true';end if;
 insert into notes(uid,title,link) select r.uid,concat(edu.actor_label(me),' · Новое сообщение',(select case when pair is null then ' · '||title end from rooms where id=scope_id)),'/chats?room='||scope_id||'&message='||cnt from roster r
 left join people p on p.uid=r.uid where r.room=scope_id and r.uid<>me and not r.muted and coalesce(p.alerts,true)
 and not exists(select from blocks where uid=r.uid and target=me);
 else
 select * into msg from posts where room=scope_id and id=mid and not removed and id>(select direct_cleared_through from roster where room=scope_id and uid=me) for update;
 if not found then raise exception 'post';end if;
 if op='pin_post' and exists(select from roster where room=scope_id and uid=me and moderator) then
 update rooms set pinned_post=case when pinned_post=mid then null else mid end where id=scope_id;
 elsif op='review' and action in ('revision','approved') and exists(select from rooms g join people p on p.uid=me and edu.is_mentor(me) where g.id=scope_id and g.kind='mentor' and g.owner_id=msg.author and msg.author<>me) then
 update posts set review=action where id=mid;
 insert into notes(uid,title,link) values(msg.author,case when action='revision' then 'Наставник запросил доработку' else 'Работа одобрена наставником' end,'/chats?room='||scope_id);
 elsif op='like' then
 delete from likes where uid=me and post=mid;
 if not found then insert into likes values(mid,me);end if;
 elsif op='block' and msg.author<>me then insert into blocks values(me,msg.author) on conflict do nothing;
 elsif op='flag' and msg.author<>me then insert into flags(uid,post) values(me,mid) on conflict do nothing;return 'true';
 elsif op='edit' and msg.author=me then update posts set review=null,body=trim(args->>'body'),edited=true where id=mid;
 elsif op='remove' and (msg.author=me or exists(select from roster where room=scope_id and uid=me and moderator)) then
 update posts set body='Сообщение удалено',removed=true where id=mid;
 else raise exception 'denied';end if;
 end if;
 insert into public.edu_updates(uid) select uid from roster where room=scope_id order by uid on conflict(uid) do update set stamp=clock_timestamp();
 return 'true';
end $function$;
CREATE OR REPLACE FUNCTION public.edu_media_access(path text, writing boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'edu'
AS $function$
declare parts text[]:=string_to_array(path,'/');me uuid:=auth.uid();
begin
 if not edu.allowed(me) or array_length(parts,1)<>3 then return false;end if;
 if parts[1]='personal' then
 if not writing and storage.allow_only_operation('storage.object.get_authenticated') and parts[3] in ('avatar.webp','cover.webp') and public.is_admin() is true and exists(
    select from edu.profile_inspection_access a where a.actor=me and a.target::text=parts[2] and a.expires_at>now()
 ) then return true; end if;
 
 return parts[3] in ('avatar.webp','cover.webp') and
 (parts[2]=me::text or (not writing and exists(
 select from edu.people p where p.uid::text=parts[2] and p.share_profile and edu.allowed(p.uid)
 and not exists(select from edu.blocks bl where (bl.uid,bl.target) in ((me,p.uid),(p.uid,me))))));
 end if;
 if parts[1]='project' and parts[2] ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
   and parts[3] ~ '^[a-f0-9-]{36}_[a-f0-9-]{36}[.](webp|pdf)$' then
   return public.edu_project_access(parts[2]::uuid)
     and (not writing or split_part(parts[3],'_',1)=me::text);
 end if;
 if parts[1]='room' and parts[3] ~ '^[0-9a-f-]{36}_[0-9a-f-]{36}[.](webp|pdf)$' then
 return exists(select from roster where room::text=parts[2] and uid=me)
 and case when writing then split_part(parts[3],'_',1)=me::text else
 exists(select from posts p where p.room::text=parts[2] and p.attachment=path and p.id>(select direct_cleared_through from roster where room::text=parts[2] and uid=me) and not removed and not exists(select from blocks where uid=me and target=p.author)) end;
 end if;
 return false;
end $function$;
-- Existing grants and RLS policies remain in force; no new direct table access.

