
create or replace function public.edu_xp_leaderboard() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog
as $$
declare me uuid:=auth.uid(); my_handle text; included boolean; results jsonb; points_self bigint; place_self bigint;
begin
 if me is null or edu.allowed(me) is not true then raise exception 'Active account required' using errcode='42501';end if;
 select handle into my_handle from edu.people where uid=me and discover and handle is not null;
 select exists(select 1 from edu.xp_leaderboard_optins where person=me and handle=my_handle) into included;
 select coalesce(sum(points),0) into points_self from edu.xp_ledger where person=me and source in ('course','achievement');
 with totals as (
  select p.uid as person,p.handle,sum(x.points) as points
  from edu.xp_leaderboard_optins o join edu.people p on p.uid=o.person and p.handle=o.handle and p.discover
  join edu.xp_ledger x on x.person=p.uid and x.source in ('course','achievement')
  where edu.allowed(p.uid) group by p.uid,p.handle
 ), ranked as (
  select rank() over (order by points desc) as place,handle,points,person=me as is_me from totals
 ), first_rows as (select * from ranked order by points desc,handle limit 50)
 select (select coalesce(jsonb_agg(to_jsonb(r) order by r.points desc,r.handle),'[]'::jsonb) from first_rows r),
        (select place from ranked where is_me)
 into results,place_self;
 return jsonb_build_object('can_opt_in',my_handle is not null,'joined',included,'rows',results,'personal_points',points_self,'personal_place',place_self);
end $$;
revoke all on function public.edu_xp_leaderboard() from public,anon;
grant execute on function public.edu_xp_leaderboard() to authenticated;
notify pgrst,'reload schema';
