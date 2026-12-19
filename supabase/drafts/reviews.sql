begin;
create table edu.reviews (
 id uuid primary key default gen_random_uuid(), author uuid not null references auth.users,
 body text not null check(length(body) between 12 and 1200),
 created timestamptz not null default now(), hidden boolean not null default false
);
create table edu.review_reports (
 review uuid references edu.reviews, reporter uuid references auth.users,
 created timestamptz not null default now(), primary key(review,reporter)
);
create table edu.review_audit (
 review uuid not null references edu.reviews, actor uuid not null references auth.users,
 reason text not null, created timestamptz not null default now()
);
alter table edu.reviews enable row level security;
alter table edu.review_reports enable row level security;
alter table edu.review_audit enable row level security;
create function public.edu_reviews(op text, args jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=pg_catalog,edu as $$
declare
 actor_id uuid := auth.uid();
 review_id uuid := (args->>'id')::uuid;
 reason_text text := trim(args->>'reason');
begin
 if op='list' then
   return (select coalesce(jsonb_agg(t),'[]') from
      (select id,body,created,coalesce(author=actor_id,false) as mine from reviews where not hidden order by created desc limit 50) t);
 end if;
 if not edu.allowed(actor_id) then raise exception 'unauthorized';end if;
 perform pg_advisory_xact_lock(hashtextextended(actor_id::text, 1));
 if op='post' then
   if exists(select from reviews where author=actor_id and created>now()-interval '1 day') then
     return jsonb_build_object('failure','Можно оставить один отзыв в сутки.');
   end if;
   insert into reviews(author,body) values(actor_id,trim(args->>'body'));
 elsif op='flag' then
   if not exists(select from reviews where id=review_id and author<>actor_id and not hidden) then raise exception 'denied';end if;
   if (select count(*) from review_reports where reporter=actor_id and created>now()-interval '1 day')>=10 then
     return jsonb_build_object('failure','Достигнут дневной лимит жалоб.');
   end if;
   insert into review_reports(review,reporter) values(review_id,actor_id) on conflict do nothing;
 elsif op in ('queue','hide') then
   if public.is_admin() is not true then raise exception 'denied';end if;
   if op='queue' then
     return (select coalesce(jsonb_agg(t),'[]') from (select r.id,r.body,r.created
       from reviews r where not r.hidden and exists(select from review_reports f where f.review=r.id)
       order by r.created limit 50)t);
   end if;
   if reason_text is null or length(reason_text) not between 8 and 400 then raise exception 'reason';end if;
   update reviews set hidden=true where id=review_id and not hidden;
   if not found then raise exception 'review';end if;
   insert into review_audit(review,actor,reason) values(review_id,actor_id,reason_text);
 else
   raise exception 'operation';
 end if;
 return 'true'::jsonb;
end $$;
revoke all on function public.edu_reviews(text,jsonb) from public;
grant execute on function public.edu_reviews(text,jsonb) to anon,authenticated;
commit;
