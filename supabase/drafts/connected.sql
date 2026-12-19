-- Draft only. Verify legacy column types, ownership, grants and RLS before staging.
begin;
create schema edu;
revoke all on schema edu from public,anon,authenticated;
create table edu.people(
 uid uuid primary key references auth.users on delete cascade,
 handle text unique check(handle ~ '^[a-z0-9_]{3,24}$' and handle not in
 ('admin','administrator','support','system','root','moderator','ugra','mentor','teacher','official','security','help')),
 changed timestamptz, bio text not null default '' check(length(bio)<=400),
 interests text not null default '' check(length(interests)<=400),
 discover boolean not null default false, messages boolean not null default false,
 invites boolean not null default false, alerts boolean not null default true,
 verified text check(verified in ('Наставник','Преподаватель','Администратор'))
);
create table edu.lesson_position(
 uid uuid primary key references auth.users on delete cascade,
 course_id bigint not null check(course_id>0),
 lesson integer not null check(lesson between 0 and 9999)
);
alter table edu.lesson_position enable row level security;
create table edu.limits(uid uuid references auth.users on delete cascade,kind text,ts timestamptz,n int,primary key(uid,kind));
create table edu.rooms(id uuid primary key default gen_random_uuid(),owner_id uuid references auth.users,
 kind text not null check(kind in ('direct','group','study','community','mentor')),
 title text not null check(length(title) between 1 and 100), about text, rules text, pinned_post bigint, pair text unique);
create table edu.roster(room uuid references edu.rooms on delete cascade,uid uuid references auth.users on delete cascade,
 moderator boolean default false,pinned boolean default false,muted boolean default false,
 seen bigint default 0,primary key(room,uid));
create table edu.requests(id uuid primary key default gen_random_uuid(),member_role text default 'member' check(member_role in ('member','mentor')),sender uuid not null references auth.users,
 recipient uuid not null references auth.users,kind text not null check(kind in ('project','direct','group','mentor')),
 scope uuid, status text default 'pending' not null check(status in ('pending','accepted','declined','revoked','expired')),
 expires timestamptz default now()+interval '7 days',created timestamptz default now(),check(sender<>recipient));
create unique index edu_one_request on edu.requests(recipient,kind,(coalesce(scope,sender))) where status='pending';
create table edu.notes(id bigint generated always as identity primary key,uid uuid not null references auth.users,
 title text,link text,seen boolean default false,created timestamptz default now());
create table edu.posts(id bigint generated always as identity primary key,room uuid not null references edu.rooms,
 author uuid not null references auth.users,review text,attachment text,body text not null check(length(body) between 1 and 4000),
 created timestamptz default now(),nonce uuid not null,unique(author,nonce),reply bigint references edu.posts,edited boolean default false,removed boolean default false);
create table edu.likes(post bigint references edu.posts,uid uuid references auth.users,primary key(post,uid));
create table edu.blocks(uid uuid references auth.users,target uuid references auth.users,primary key(uid,target));
create table edu.flags(id bigint generated always as identity primary key,uid uuid references auth.users,post bigint references edu.posts,created timestamptz default now(),resolved boolean default false,unique(uid,post));
create table edu.audit(id bigint generated always as identity primary key,actor uuid references auth.users,target uuid references auth.users,action text,reason text,created timestamptz default now());
do $$ declare t text; begin
 for t in select tablename from pg_tables where schemaname='edu' loop
 execute format('alter table edu.%I enable row level security',t);
 end loop;
end $$;
revoke all on all tables in schema edu from public,anon,authenticated;

-- Realtime sends only a private invalidation marker. Content is always re-authorized.
create table public.edu_updates(uid uuid primary key references auth.users on delete cascade,stamp timestamptz default clock_timestamp());
alter table public.edu_updates enable row level security;
revoke all on public.edu_updates from public,anon,authenticated;
grant select on public.edu_updates to authenticated;
create policy own_update on public.edu_updates for select to authenticated using(uid=(select auth.uid()));
do $$ begin
 if exists(select from pg_publication where pubname='supabase_realtime' and not puballtables) then
 alter publication supabase_realtime add table public.edu_updates;
 end if;
end $$;
create function edu.invalidate() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
 insert into public.edu_updates(uid) values(new.uid) on conflict(uid) do update set stamp=clock_timestamp();
 return new;
end $$;
create function edu.actor_label(actor uuid) returns text language sql stable set search_path=pg_catalog as $$
 select coalesce((select nullif(trim(concat_ws(' ',first_name,last_name)),'') from public.profiles where id=actor),
 (select '@'||handle from edu.people where uid=actor),'Участник')
$$;
create trigger edu_note after insert or update of seen on edu.notes for each row execute function edu.invalidate();
create function edu.allowed(person uuid) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select exists(select from auth.users where id=person and (banned_until is null or banned_until<=now()) and deleted_at is null)
$$;
create function public.edu_api(op text,args jsonb default '{}') returns jsonb language plpgsql security definer
 set search_path=pg_catalog,edu as $$
declare
 me uuid:=auth.uid(); target_id uuid; scope_id uuid:=(args->>'scope')::uuid; rid uuid;
 h text:=lower(trim(args->>'name')); old people; req requests; k text:=args->>'kind'; cnt int; result jsonb;
 mid bigint:=(args->>'post')::bigint; msg posts; label text; action text:=args->>'action'; pair_key text;
begin
 if not edu.allowed(me) then raise exception 'unauthorized'; end if;
 if op in ('available','search','invite','send','create','flag','admin') then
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
 select jsonb_build_object('handle',coalesce(handle,''),'bio',bio,'interests',interests,'discover',discover,'messages',messages,'invites',invites,'alerts',alerts,'verified',verified) into result from people where uid=me;
 return coalesce(result,'{}');
 elsif op='available' then
 return to_jsonb(not exists(select from people where handle=h and uid<>me));
 elsif op='save' then
 perform pg_advisory_xact_lock(hashtext(me::text));
 select * into old from people where uid=me for update;
 h=nullif(args->>'handle','');
 if old.handle is not null and h is distinct from old.handle and (h is null or old.changed>now()-interval '30 days') then
 return jsonb_build_object('failure','Изменить имя можно через 30 дней после предыдущей смены.'); end if;
 if length(trim(args->>'first_name')) not between 1 and 70 or length(args->>'last_name')>70 then raise exception 'name'; end if;
 insert into people(uid,handle,changed,bio,interests,discover,messages,invites,alerts)
 values(me,h,case when h is distinct from old.handle then now() else old.changed end,args->>'bio',args->>'interests',(args->>'discover')::boolean,(args->>'messages')::boolean,(args->>'invites')::boolean,(args->>'alerts')::boolean)
 on conflict(uid) do update set handle=excluded.handle,changed=excluded.changed,bio=excluded.bio,interests=excluded.interests,discover=excluded.discover,messages=excluded.messages,invites=excluded.invites,alerts=excluded.alerts;
 update public.profiles set first_name=trim(args->>'first_name'),last_name=trim(args->>'last_name'),class_num=(args->>'class_num')::int,class_range=args->>'class_range',updated_at=now() where id=me;
 if not found then raise exception 'missing profile'; end if;
 return 'true';
 elsif op='search' then
 if length(h) not between 3 and 70 then return '[]';end if;
 return (select coalesce(jsonb_agg(t),'[]') from (
 select p.handle,concat_ws(' ',f.first_name,f.last_name) as display,p.verified,p.invites,p.messages,case when p.discover or p.verified='Наставник' then p.interests end interests,case when p.discover then p.bio end bio
 from people p join public.profiles f on f.id=p.uid where p.uid<>me and p.handle is not null and edu.allowed(p.uid)
 and (p.handle=h or (p.discover and (strpos(p.handle,h)>0 or strpos(lower(concat_ws(' ',f.first_name,f.last_name)),h)>0)))
 and not exists(select from blocks where (uid,target) in ((me,p.uid),(p.uid,me)))
 order by (p.handle=h) desc,p.handle limit 8)t);
 elsif op='invite' then
 select uid into target_id from people where handle=h and uid<>me and edu.allowed(uid)
 and case when k='mentor' then verified='Наставник' and invites when k='direct' then messages else invites end;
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
 if args->>'role'='mentor' and k='project' and not exists(select from people where uid=target_id and verified='Наставник') then raise exception 'role';end if;
 insert into requests(sender,recipient,kind,scope,member_role) values(me,target_id,k,scope_id,case when k='project' and args->>'role'='mentor' then 'mentor' else 'member' end) on conflict do nothing returning id into rid;
 if not found then return jsonb_build_object('failure','Приглашение уже отправлено.');end if;
 insert into notes(uid,title,link) values(target_id,concat(edu.actor_label(me),' · ',case k when 'direct' then 'Запрос на переписку' when 'mentor' then 'Запрос наставничества' when 'project' then concat('Приглашение в проект ',label) else concat('Приглашение в группу ',label) end),'/notifications?request='||rid);
 return 'true';
 elsif op='inbox' then
 return jsonb_build_object('unread',(select count(*) from notes where uid=me and not seen),'notes',(select coalesce(jsonb_agg(t),'[]') from (select id,title,link,seen from notes where uid=me order by id desc limit 80)t),
 'requests',(select coalesce(jsonb_agg(t),'[]') from (select r.id,r.kind,case when r.status='accepted' and r.kind='project' and exists(select from public.project_members pm where pm.project_id=r.scope and pm.user_id=me) then r.scope end project,r.member_role,r.sender=me outgoing,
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
 if req.member_role='mentor' and not exists(select from people where uid=me and verified='Наставник') then raise exception 'role';end if;
 insert into public.project_members(project_id,user_id,role) values(req.scope,me,req.member_role) on conflict do nothing;
 elsif req.kind='group' then
 select id into rid from rooms where id=req.scope and owner_id=req.sender and kind in ('group','community','study') for update;
 if not found then raise exception 'owner';end if;
 insert into roster(room,uid) values(rid,me) on conflict do nothing;
 else
 if req.kind='mentor' and not exists(select from people where uid=me and verified='Наставник') then raise exception 'role'; end if;
 pair_key=req.kind||least(me,req.sender)::text||greatest(me,req.sender)::text;
 insert into rooms(owner_id,kind,title,pair) values(req.sender,req.kind,'Диалог',pair_key) on conflict(pair) do update set pair=excluded.pair returning id into rid;
 insert into roster(room,uid) values(rid,me),(rid,req.sender) on conflict do nothing;
 end if;end if;
 update requests set status=action where id=req.id;
 update notes set seen=true where uid=me and not seen and link='/notifications?request='||req.id;
 insert into notes(uid,title,link) values(case when me=req.sender then req.recipient else req.sender end,
 case action when 'accepted' then 'Приглашение принято' when 'declined' then 'Запрос отклонён' else 'Приглашение отозвано' end,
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
 return (select coalesce(jsonb_agg(t),'[]') from (select g.id,g.kind,g.owner_id=me as owner,g.about,g.rules,r.moderator,(select body from posts where id=g.pinned_post and not removed and not exists(select from blocks where uid=me and target=author)) pinned_text,r.muted,r.pinned,
 case when g.pair is null then g.title else (select coalesce(nullif(trim(concat_ws(' ',f.first_name,f.last_name)),''),'@'||p.handle) from roster a join people p on p.uid=a.uid join public.profiles f on f.id=a.uid where a.room=g.id and a.uid<>me limit 1) end title,
 (select count(*) from posts where room=g.id and id>r.seen and author<>me and not removed and not exists(select from blocks where uid=me and target=author)) unread,
 contact.avatar,contact.handle,latest.preview,latest.sent,latest.last_id
 from rooms g join roster r on r.room=g.id and r.uid=me
 left join lateral (select f.avatar_url avatar,p.handle from roster a join people p on p.uid=a.uid join public.profiles f on f.id=a.uid where g.pair is not null and a.room=g.id and a.uid<>me limit 1) contact on true
 left join lateral (select id last_id,created sent,coalesce(nullif(left(body,90),''),'Вложение') preview from posts where room=g.id and not exists(select from blocks where uid=me and target=author) order by id desc limit 1) latest on true
 order by r.pinned desc,last_id desc nulls last,g.id)t);
 elsif op='counts' then
 return jsonb_build_object('notes',(select count(*) from notes where uid=me and not seen),'messages',
 (select count(*) from notes where uid=me and link like '/projects/%?tab=discussion' and not seen)+(select count(*) from posts p join roster r on r.room=p.room where r.uid=me and not r.muted and p.id>r.seen and p.author<>me and not p.removed and not exists(select from blocks where uid=me and target=p.author)));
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
 return (select coalesce(jsonb_agg(t order by t.id),'[]') from (select m.id,m.author=me mine,p.handle,trim(concat_ws(' ',f.first_name,f.last_name)) as display,f.avatar_url avatar,m.body,m.review,m.attachment,m.created,m.edited,m.removed,m.reply,
 (select count(*) from likes where post=m.id) likes
 from posts m left join people p on p.uid=m.author left join public.profiles f on f.id=m.author where m.room=scope_id and m.id<coalesce((args->>'before')::bigint,9223372036854775807)
 and not exists(select from blocks where uid=me and target=m.author) order by m.id desc limit 40)t);
 elsif op='read' then
 update notes set seen=true where uid=me and not seen and link='/chats?room='||scope_id and created<=(select created from posts where id=mid and room=scope_id);
 update roster set seen=greatest(seen,coalesce((select id from posts where room=scope_id and id=mid),0)) where room=scope_id and uid=me;return 'true';
 elsif op='pin' then update roster set pinned=not pinned where room=scope_id and uid=me;return 'true';
 elsif op='mute' then update roster set muted=not muted where room=scope_id and uid=me;return 'true';
 elsif op='send' then
 if exists(select from roster r join blocks b on (b.uid,b.target) in ((me,r.uid),(r.uid,me)) join rooms g on g.id=r.room where r.room=scope_id and g.pair is not null) then raise exception 'blocked';end if;
 if mid is not null and not exists(select from posts where id=mid and room=scope_id and not removed) then raise exception 'reply';end if;
 if args->>'attachment' is not null and not (args->>'attachment' ~ ('^room/'||scope_id::text||'/'||me::text||'_[0-9a-f-]{36}[.](webp|pdf)$')) then raise exception 'attachment';end if;
 insert into posts(room,author,attachment,body,nonce,reply) values(scope_id,me,args->>'attachment',trim(args->>'body'),(args->>'nonce')::uuid,mid)
 on conflict(author,nonce) do nothing returning id into cnt;
 if not found then return 'true';end if;
 insert into notes(uid,title,link) select r.uid,concat(edu.actor_label(me),' · Новое сообщение',(select case when pair is null then ' · '||title end from rooms where id=scope_id)),'/chats?room='||scope_id from roster r
 left join people p on p.uid=r.uid where r.room=scope_id and r.uid<>me and not r.muted and coalesce(p.alerts,true)
 and not exists(select from blocks where uid=r.uid and target=me);
 else
 select * into msg from posts where room=scope_id and id=mid and not removed for update;
 if not found then raise exception 'post';end if;
 if op='pin_post' and exists(select from roster where room=scope_id and uid=me and moderator) then
 update rooms set pinned_post=case when pinned_post=mid then null else mid end where id=scope_id;
 elsif op='review' and action in ('revision','approved') and exists(select from rooms g join people p on p.uid=me and p.verified='Наставник' where g.id=scope_id and g.kind='mentor' and g.owner_id=msg.author and msg.author<>me) then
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
end $$;
revoke all on function public.edu_api(text,jsonb) from public,anon;
grant execute on function public.edu_api(text,jsonb) to authenticated;
create function public.edu_moderation_log(actor_id uuid,subject uuid,reason_text text,event_name text) returns boolean
 language plpgsql security definer set search_path=pg_catalog,edu as $$
begin
 if actor_id=subject or not edu.allowed(actor_id) or exists(select from people where uid=subject and verified='Администратор') then return false;end if;
 if event_name like '%requested' and (select count(*) from audit where actor=actor_id and created>now()-interval '1 hour')>=20 then return false;end if;
 insert into audit(actor,target,action,reason) values(actor_id,subject,event_name,reason_text);
 return true;
end $$;
revoke all on function public.edu_moderation_log(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.edu_moderation_log(uuid,uuid,text,text) to service_role;
commit;
