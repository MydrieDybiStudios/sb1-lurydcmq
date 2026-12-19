
alter table edu.article_submissions
  add column reviewed_at timestamptz,
  add column reviewer uuid references auth.users(id) on delete set null;
-- Previously submitted articles without an independent review return to the queue; content remains intact.
update edu.article_submissions set published_at=null where published_at is not null and reviewed_at is null;
create or replace function public.edu_articles(p_op text,p_id bigint default null,p_title text default null,p_body text default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog
as $$
declare actor uuid:=auth.uid(); staff boolean; heading text:=btrim(coalesce(p_title,'')); copy text:=btrim(coalesce(p_body,''));
begin
 if p_op='published' then
  return coalesce((select jsonb_agg(to_jsonb(q) order by q.published_at desc,q.id desc) from (
   select a.id,a.title,a.body,a.published_at,coalesce(p.handle,'участник') as handle
   from edu.article_submissions a left join edu.people p on a.author=p.uid
   where a.published_at is not null and a.reviewed_at is not null order by a.published_at desc,a.id desc limit 100
  ) q),'[]'::jsonb);
 end if;
 if actor is null or edu.allowed(actor) is not true then raise exception 'Session required' using errcode='42501'; end if;
 staff:=coalesce(public.is_admin(),false);
 if p_op='pending' and staff then
  return coalesce((select jsonb_agg(to_jsonb(q) order by q.id asc) from (
   select a.id,a.title,a.body,coalesce(p.handle,'участник') as handle,a.created_at,a.author is distinct from actor as can_review
   from edu.article_submissions a left join edu.people p on a.author=p.uid
   where a.published_at is null and a.rejected_at is null order by a.id asc limit 100
  ) q),'[]'::jsonb);
 elsif p_op in ('approve','reject') and staff then
  update edu.article_submissions set published_at=case when p_op='approve' then now() end,
   rejected_at=case when p_op='reject' then now() end, reviewer=actor,reviewed_at=now()
  where id=p_id and author is distinct from actor and published_at is null and rejected_at is null and reviewed_at is null;
  return jsonb_build_object('ok',found);
 elsif p_op='submit' then
  if char_length(heading) not between 5 and 120 or char_length(copy) not between 50 and 16000 then
   raise exception 'Invalid article length' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('article:'||actor::text,771931));
  if (select count(*) from edu.article_submissions where author=actor and created_at>now()-interval '1 day')>=5 then
   return jsonb_build_object('failure','Сегодня уже отправлено пять материалов.');
  end if;
  insert into edu.article_submissions(author,title,body) values(actor,heading,copy);
  return jsonb_build_object('ok',true);
 end if;
 raise exception 'Operation not permitted' using errcode='42501';
end $$;
revoke all on function public.edu_articles(text,bigint,text,text) from public,anon,authenticated;
grant execute on function public.edu_articles(text,bigint,text,text) to anon,authenticated;
notify pgrst,'reload schema';
