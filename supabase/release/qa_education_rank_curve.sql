-- Levels describe XP already earned. They do not mint points or change leaderboard rules.
create function edu.study_rank(xp bigint) returns jsonb
language sql immutable set search_path=pg_catalog as $fn$
 with points as (select greatest(coalesce(xp,0),0::bigint) n),
 tiers(level,start_at,end_at,rank_title,next_rank_title) as (
   values
    (1,0,100,'Стажёр','Курсант'),
    (2,100,200,'Курсант','Практикант'),
    (3,200,325,'Практикант','Младший техник'),
    (4,325,450,'Младший техник','Техник'),
    (5,450,600,'Техник','Старший техник'),
    (6,600,775,'Старший техник','Младший специалист'),
    (7,775,975,'Младший специалист','Специалист'),
    (8,975,1200,'Специалист','Старший специалист'),
    (9,1200,1450,'Старший специалист','Инженер'),
    (10,1450,1750,'Инженер','Ведущий инженер'),
    (11,1750,2100,'Ведущий инженер','Главный инженер'),
    (12,2100,2500,'Главный инженер','Эксперт'),
    (13,2500,3000,'Эксперт','Эксперт отрасли')
 ), active as (
   select p.n,t.level::bigint,t.start_at::bigint,t.end_at::bigint,t.rank_title,t.next_rank_title,0::bigint mastery_stars
    from tiers t cross join points p where p.n>=t.start_at and p.n<t.end_at
   union all
   select p.n,14,p.n-(p.n-3000)%750,
     p.n-(p.n-3000)%750+750,'Эксперт отрасли',null::text,(p.n-3000)/750
    from points p where p.n>=3000
 )
 select jsonb_build_object('level',level,'max_level',14,'rank_title',rank_title,'next_rank_title',next_rank_title,
   'level_xp',n-start_at,'next_level_xp',end_at-start_at,'xp_to_next',end_at-n,'next_level_total_xp',end_at,
   'mastery_stars',mastery_stars)
 from active
$fn$;
revoke all on function edu.study_rank(bigint) from public,anon,authenticated;

do $patch$
declare src text; a text:='RETURN jsonb_build_object(''total_xp'',xp_total,''level'',1+xp_total/100,';
begin
 select pg_get_functiondef('public.edu_my_xp()'::regprocedure) into strict src;
 if strpos(src,a)=0 then raise exception 'XP progress function does not match expected version';end if;
 src:=regexp_replace(src,$old$RETURN jsonb_build_object\('total_xp',xp_total,'level',1\+xp_total/100,[[:space:]]*'level_xp',xp_total%100,'next_level_xp',100,'xp_to_next',100-xp_total%100,[[:space:]]*'recent',recent,'achievements',badges\);$old$,
 $new$RETURN edu.study_rank(xp_total)||jsonb_build_object('total_xp',xp_total,'recent',recent,'achievements',badges);$new$);
 if strpos(src,'RETURN edu.study_rank(xp_total)')=0 then raise exception 'XP progress rule was not patched';end if;
 execute src;
end $patch$;
