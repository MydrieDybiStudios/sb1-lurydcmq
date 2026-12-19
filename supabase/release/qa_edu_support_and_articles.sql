
create table edu.support_threads (
  owner uuid primary key references auth.users(id) on delete cascade,
  assignee uuid references auth.users(id) on delete set null,
  status text not null default 'open' check (status in ('open','resolved')),
  updated_at timestamptz not null default now(),
  owner_read bigint not null default 0
);
create index support_queue_order on edu.support_threads(status,updated_at desc);
create table edu.support_messages (
  id bigint generated always as identity primary key,
  owner uuid not null references edu.support_threads(owner) on delete cascade,
  sender uuid references auth.users(id) on delete set null,
  staff boolean not null,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index support_message_thread on edu.support_messages(owner,id desc);
alter table edu.support_threads enable row level security;
alter table edu.support_messages enable row level security;
revoke all on edu.support_threads,edu.support_messages from public,anon,authenticated;

create function public.edu_support(p_op text,p_owner uuid default null,p_text text default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog
as $$
declare actor uuid:=auth.uid(); staff boolean; ticket uuid; item edu.support_threads%rowtype; words text:=btrim(coalesce(p_text,''));
begin
 if actor is null or edu.allowed(actor) is not true then raise exception 'Session required' using errcode='42501'; end if;
 staff:=coalesce(public.is_admin(),false);
 if p_op='inbox' then
   return jsonb_build_object('staff',staff,'threads',coalesce((
    select jsonb_agg(to_jsonb(t) order by t.updated_at desc) from (
      select a.owner, a.assignee, coalesce(p.handle,'участник') as handle, a.status,a.updated_at,
      (select count(*) from edu.support_messages m where m.owner=a.owner and m.staff and m.id>a.owner_read) as unread,
      (select m.body from edu.support_messages m where m.owner=a.owner order by m.id desc limit 1) as preview
      from edu.support_threads a left join edu.people p on a.owner=p.uid
      where a.owner=actor or staff order by a.updated_at desc limit 100
    ) t),'[]'::jsonb));
 end if;
 ticket:=coalesce(p_owner,actor);
 if not staff and ticket<>actor then raise exception 'Not your conversation' using errcode='42501'; end if;
 if p_op='read' then
    if ticket=actor then
      update edu.support_threads t set owner_read=greatest(t.owner_read,coalesce((select max(id) from edu.support_messages where owner=ticket and edu.support_messages.staff),0))
       where t.owner=ticket;
    end if;
    return coalesce((select jsonb_agg(to_jsonb(m) order by m.id) from (
       select sm.id,sm.body,sm.created_at,sm.staff,coalesce(p.handle,'участник') as handle
       from edu.support_messages sm left join edu.people p on p.uid=sm.sender
       where sm.owner=ticket order by sm.id desc limit 100
    ) m),'[]'::jsonb);
 end if;
 if p_op='send' and char_length(words) not between 1 and 4000 then raise exception 'Invalid message' using errcode='22023'; end if;
 if p_op='send' and ticket=actor then
   insert into edu.support_threads(owner) values(actor) on conflict do nothing;
 end if;
 select * into item from edu.support_threads where owner=ticket for update;
 if not found then raise exception 'Conversation missing' using errcode='22023'; end if;
 if p_op='claim' then
   if not staff or ticket=actor then raise exception 'Staff only' using errcode='42501'; end if;
   if item.status<>'open' then return jsonb_build_object('failure','Обращение закрыто.'); end if;
   if item.assignee is not null and item.assignee<>actor and edu.allowed(item.assignee) and
         exists(select 1 from public.profiles p where p.id=item.assignee and p.role='admin') then
      return jsonb_build_object('failure','Обращение уже взял другой администратор.');
   end if;
   update edu.support_threads set assignee=actor, updated_at=now() where owner=ticket;
 elsif p_op='resolve' then
   if not staff or item.assignee is distinct from actor or ticket=actor then raise exception 'Assigned staff only' using errcode='42501'; end if;
   update edu.support_threads set status='resolved',assignee=null,updated_at=now() where owner=ticket;
 elsif p_op='send' then
   if ticket<>actor and (not staff or item.assignee is distinct from actor or item.status<>'open') then
     raise exception 'Assigned staff only' using errcode='42501';
   end if;
   if (select count(*) from edu.support_messages where sender=actor and owner=ticket and created_at>now()-interval '1 minute')>=12 then
      return jsonb_build_object('failure','Подождите минуту перед следующим сообщением.');
   end if;
   insert into edu.support_messages(owner,sender,staff,body) values(ticket,actor,ticket<>actor,words);
   update edu.support_threads set status='open',updated_at=now() where owner=ticket;
 else raise exception 'Unknown operation' using errcode='22023';
 end if;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.edu_support(text,uuid,text) from public,anon;
grant execute on function public.edu_support(text,uuid,text) to authenticated;

create table edu.article_submissions (
 id bigint generated always as identity primary key,
 author uuid references auth.users(id) on delete set null,
 title text not null check (char_length(title) between 5 and 120),
 body text not null check (char_length(body) between 50 and 16000),
 created_at timestamptz not null default now(),
 published_at timestamptz,
 rejected_at timestamptz
);
create index article_submission_pending on edu.article_submissions(id desc) where published_at is null and rejected_at is null;
create index article_submission_published on edu.article_submissions(id desc) where published_at is not null;
alter table edu.article_submissions enable row level security;
revoke all on edu.article_submissions from public,anon,authenticated;
create function public.edu_articles(p_op text,p_id bigint default null,p_title text default null,p_body text default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog
as $$
declare actor uuid:=auth.uid(); staff boolean; heading text:=btrim(coalesce(p_title,'')); copy text:=btrim(coalesce(p_body,''));
begin
 if p_op='published' then 
   return coalesce((select jsonb_agg(to_jsonb(q) order by q.id desc) from (
    select a.id,a.title,a.body,a.published_at,coalesce(p.handle,'участник') as handle
    from edu.article_submissions a left join edu.people p on a.author=p.uid 
    where a.published_at is not null order by a.id desc limit 100
   ) q),'[]'::jsonb);
 end if;
 if actor is null or edu.allowed(actor) is not true then raise exception 'Session required' using errcode='42501'; end if;
 staff:=coalesce(public.is_admin(),false);
 if p_op='pending' and staff then 
   return coalesce((select jsonb_agg(to_jsonb(q) order by q.id desc) from (
    select a.id,a.title,a.body,coalesce(p.handle,'участник') as handle
    from edu.article_submissions a left join edu.people p on a.author=p.uid 
    where a.published_at is null and a.rejected_at is null order by a.id desc limit 70
   ) q),'[]'::jsonb);
 elsif p_op in ('approve','reject') and staff then 
   update edu.article_submissions set published_at=case when p_op='approve' then now() end,rejected_at=case when p_op='reject' then now() end
    where id=p_id and published_at is null and rejected_at is null;
   return jsonb_build_object('ok',found);
 elsif p_op='submit' or (p_op='publish' and staff) then
   if char_length(heading) not between 5 and 120 or char_length(copy) not between 50 and 16000 then
     raise exception 'Invalid article length' using errcode='22023';
   end if;
   if not staff and (select count(*) from edu.article_submissions where author=actor and created_at>now()-interval '1 day')>=5 then 
     return jsonb_build_object('failure','Сегодня уже отправлено пять материалов.');
   end if;
   insert into edu.article_submissions(author,title,body,published_at) values(actor,heading,copy,case when p_op='publish' then now() end);
   return jsonb_build_object('ok',true);
 end if;
 raise exception 'Operation not permitted' using errcode='42501';
end $$;
revoke all on function public.edu_articles(text,bigint,text,text) from public,anon,authenticated;
grant execute on function public.edu_articles(text,bigint,text,text) to anon,authenticated;
notify pgrst,'reload schema';
