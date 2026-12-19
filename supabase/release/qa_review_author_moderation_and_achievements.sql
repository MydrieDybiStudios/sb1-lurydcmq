ALTER TABLE edu.reviews ADD COLUMN show_author boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION public.edu_reviews(op text, args jsonb default '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,edu AS $$
DECLARE actor_id uuid := auth.uid(); review_id uuid := (args->>'id')::uuid;
        reason_text text := trim(args->>'reason'); author_id uuid;
BEGIN
 IF op='list' THEN
  RETURN (SELECT coalesce(jsonb_agg(t),'[]') FROM
   (SELECT r.id,r.body,r.created,coalesce(r.author=actor_id,false) AS mine,
    CASE WHEN r.show_author AND edu.allowed(r.author) THEN p.handle END AS author_handle
    FROM reviews r LEFT JOIN people p ON p.uid=r.author WHERE NOT r.hidden ORDER BY r.created DESC LIMIT 50) t);
 END IF;
 IF NOT edu.allowed(actor_id) THEN RAISE EXCEPTION 'unauthorized' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(actor_id::text,1));
 IF op='post' THEN
  IF EXISTS(SELECT FROM reviews WHERE author=actor_id AND created>now()-interval '1 day') THEN
   RETURN jsonb_build_object('failure','Можно оставить один отзыв в сутки.');
  END IF;
  IF coalesce((args->>'show_author')::boolean,false) AND NOT EXISTS(SELECT FROM people WHERE uid=actor_id AND handle IS NOT NULL) THEN
    RETURN jsonb_build_object('failure','Сначала выберите юзернейм в профиле или опубликуйте отзыв анонимно.');
  END IF;
  INSERT INTO reviews(author,body,show_author) VALUES(actor_id,trim(args->>'body'),coalesce((args->>'show_author')::boolean,false));
 ELSIF op='flag' THEN
  IF NOT EXISTS(SELECT FROM reviews WHERE id=review_id AND author<>actor_id AND NOT hidden) THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  IF (SELECT count(*) FROM review_reports WHERE reporter=actor_id AND created>now()-interval '1 day')>=10 THEN
   RETURN jsonb_build_object('failure','Достигнут дневной лимит жалоб.');
  END IF;
  INSERT INTO review_reports(review,reporter) VALUES(review_id,actor_id) ON CONFLICT DO NOTHING;
 ELSIF op IN ('queue','moderation','hide','restore') THEN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  IF op IN ('queue','moderation') THEN
   RETURN (SELECT coalesce(jsonb_agg(t),'[]') FROM
    (SELECT r.id,r.body,r.created,r.hidden,
      (SELECT count(*) FROM review_reports f WHERE f.review=r.id) AS reports,
      CASE WHEN r.show_author AND edu.allowed(r.author) THEN p.handle END AS author_handle
     FROM reviews r LEFT JOIN people p ON p.uid=r.author
     WHERE op='moderation' OR (NOT r.hidden AND EXISTS(SELECT FROM review_reports f WHERE f.review=r.id))
     ORDER BY r.created DESC LIMIT 50 OFFSET greatest(0,least(coalesce((args->>'offset')::int,0),5000))) t);
  END IF;
  IF reason_text IS NULL OR length(reason_text) NOT BETWEEN 8 AND 400 THEN RAISE EXCEPTION 'reason'; END IF;
  UPDATE reviews SET hidden=(op='hide') WHERE id=review_id AND hidden IS DISTINCT FROM (op='hide') RETURNING author INTO author_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'review'; END IF;
  INSERT INTO review_audit(review,actor,reason) VALUES(review_id,actor_id,reason_text);
  INSERT INTO audit(actor,target,action,reason) VALUES(actor_id,author_id,CASE WHEN op='hide' THEN 'review_hidden' ELSE 'review_restored' END,
     reason_text || ' [отзыв ' || review_id || ']');
 ELSE RAISE EXCEPTION 'operation';
 END IF;
 RETURN 'true'::jsonb;
END $$;
INSERT INTO public.achievements(course_key,title,name,description,icon)
 SELECT 'course_'||id,'Курс завершён: '||left(title,110),'Завершённый курс','Пройдите тест по курсу на 70% или выше.','GraduationCap'
 FROM public.courses WHERE title IS NOT NULL AND length(trim(title))>0 AND id BETWEEN 1 AND 14
 ON CONFLICT(course_key) DO NOTHING;
INSERT INTO public.achievements(course_key,title,name,description,icon)
 VALUES('all_courses','Все курсы пройдены','Все курсы','Завершите 14 курсов.','Trophy')
 ON CONFLICT(course_key) DO NOTHING;
NOTIFY pgrst,'reload schema';