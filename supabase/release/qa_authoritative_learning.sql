-- Assessed courses opt in explicitly. Practice material and historical result rows stay readable.
-- Never run the stage learning compatibility fixture on production.
DO $$
BEGIN
 IF to_regprocedure('edu.allowed(uuid)') IS NULL OR to_regclass('public.completed_courses') IS NULL
 OR to_regclass('public.progress') IS NULL OR to_regclass('public.user_achievements') IS NULL
 THEN RAISE EXCEPTION 'Assessment prerequisites are missing'; END IF;
END $$;

CREATE TABLE edu.assessment_exams (
 course_id integer PRIMARY KEY REFERENCES public.courses(id) ON DELETE CASCADE,
 revision integer NOT NULL CHECK (revision > 0),
 title text NOT NULL,
 questions jsonb NOT NULL CHECK (jsonb_typeof(questions)='array' AND jsonb_array_length(questions) BETWEEN 3 AND 30),
 answer_key integer[] NOT NULL,
 CHECK (cardinality(answer_key)=jsonb_array_length(questions))
);
CREATE TABLE edu.assessment_attempts (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 course_id integer NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
 nonce uuid NOT NULL,
 revision integer NOT NULL,
 answer_signature text NOT NULL,
 score integer NOT NULL CHECK (score>=0),
 total integer NOT NULL CHECK (total>0 AND score<=total),
 submitted_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 PRIMARY KEY(user_id,course_id,nonce)
);
CREATE INDEX edu_assessment_attempts_recent ON edu.assessment_attempts(user_id,course_id,submitted_at DESC);
CREATE TABLE edu.assessment_awards (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 course_id integer NOT NULL,
 certificate_id uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
 course_name text NOT NULL,
 holder_name text NOT NULL,
 score integer NOT NULL,
 total integer NOT NULL CHECK (total>0 AND score<=total AND score*100>=70*total),
 completed_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 PRIMARY KEY(user_id,course_id)
);
ALTER TABLE edu.assessment_exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE edu.assessment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE edu.assessment_awards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON edu.assessment_exams,edu.assessment_attempts,edu.assessment_awards FROM PUBLIC,anon,authenticated;

-- Historical rows stay in place; awards and results can be written only by trusted server code.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.completed_courses,public.user_achievements,public.progress FROM PUBLIC,anon,authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.achievements FROM PUBLIC,anon,authenticated;
-- Explicitly remove column-level write grants too, if a previous environment set any.
DO $$
DECLARE p record;
BEGIN
 FOR p IN
  SELECT DISTINCT table_name, column_name, privilege_type
  FROM information_schema.column_privileges
  WHERE table_schema='public' AND table_name IN ('progress','completed_courses','achievements','user_achievements')
  AND grantee IN ('PUBLIC','anon','authenticated') AND privilege_type IN ('INSERT','UPDATE')
 LOOP
  EXECUTE format('REVOKE %s (%I) ON public.%I FROM PUBLIC,anon,authenticated',
     p.privilege_type,p.column_name,p.table_name);
 END LOOP;
END $$;

CREATE FUNCTION public.edu_assessment_questions(p_course_id integer)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog
AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT edu.allowed(auth.uid()) THEN
  RAISE EXCEPTION 'session_required' USING ERRCODE='42501';
 END IF;
 -- Rebuild safe fields rather than forwarding the authoring JSON verbatim.
 SELECT jsonb_build_object('revision',e.revision,'title',e.title,'questions',
     (SELECT jsonb_agg(jsonb_build_object('question',j->>'question','options',j->'options') ORDER BY ord)
      FROM jsonb_array_elements(e.questions) WITH ORDINALITY AS q(j,ord)))
 INTO result FROM edu.assessment_exams e JOIN public.courses c ON c.id=e.course_id
 WHERE e.course_id=p_course_id AND c.test->>'mode'='assessed';
 RETURN result;
END $$;

CREATE FUNCTION public.edu_assessment_submit(p_course_id integer,p_revision integer,p_nonce uuid,p_answers integer[])
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog
AS $$
DECLARE
 me uuid:=auth.uid(); exam edu.assessment_exams%ROWTYPE;
 submitted edu.assessment_attempts%ROWTYPE; cert edu.assessment_awards%ROWTYPE;
 n integer; points integer; course_title text; holder text; winner boolean; signature text;
BEGIN
 IF me IS NULL OR NOT edu.allowed(me) THEN
  RAISE EXCEPTION 'session_required' USING ERRCODE='42501';
 END IF;
 IF p_nonce IS NULL OR coalesce(cardinality(p_answers),0) NOT BETWEEN 3 AND 30
  OR array_ndims(p_answers)<>1 OR array_lower(p_answers,1)<>1 THEN
  RAISE EXCEPTION 'invalid_answers' USING ERRCODE='22023';
 END IF;
 signature:=md5(p_answers::text);
 PERFORM pg_advisory_xact_lock(hashtextextended(me::text||':'||p_course_id::text,839353));
 SELECT a.* INTO submitted FROM edu.assessment_attempts a
 WHERE a.user_id=me AND a.course_id=p_course_id AND a.nonce=p_nonce;
 IF FOUND THEN
  IF submitted.revision IS DISTINCT FROM p_revision OR submitted.answer_signature<>signature THEN
   RAISE EXCEPTION 'attempt_mismatch' USING ERRCODE='22023';
  END IF;
 ELSE
  SELECT e.* INTO exam FROM edu.assessment_exams e JOIN public.courses c ON c.id=e.course_id
  WHERE e.course_id=p_course_id AND c.test->>'mode'='assessed';
  IF NOT FOUND OR exam.revision IS DISTINCT FROM p_revision THEN
   RAISE EXCEPTION 'assessment_changed' USING ERRCODE='22023';
  END IF;
  n:=cardinality(exam.answer_key);
  IF n<>cardinality(p_answers) OR EXISTS (
   SELECT 1 FROM generate_series(1,n) s(i)
   WHERE p_answers[s.i] IS NULL OR p_answers[s.i]<0
     OR p_answers[s.i]>=jsonb_array_length(exam.questions->(s.i-1)->'options')
  ) THEN RAISE EXCEPTION 'invalid_answers' USING ERRCODE='22023'; END IF;
  IF (SELECT count(*) FROM edu.assessment_attempts a WHERE a.user_id=me AND a.course_id=p_course_id
      AND a.submitted_at>=statement_timestamp()-interval '1 hour')>=5 THEN
   RAISE EXCEPTION 'assessment_retry_limit' USING ERRCODE='P0001';
  END IF;
  SELECT count(*) INTO points FROM generate_series(1,n) s(i) WHERE p_answers[s.i]=exam.answer_key[s.i];
  INSERT INTO edu.assessment_attempts(user_id,course_id,nonce,revision,answer_signature,score,total)
  VALUES(me,p_course_id,p_nonce,p_revision,signature,points,n) RETURNING * INTO submitted;
  SELECT c.title INTO course_title FROM public.courses c WHERE c.id=p_course_id;
  SELECT nullif(trim(concat_ws(' ',p.first_name,p.last_name)),'') INTO holder FROM public.profiles p WHERE p.id=me;
  holder:=coalesce(holder,'Участник');
  INSERT INTO public.progress(user_id,user_name,course_id,score,total,percentage,updated_at)
  VALUES(me,holder,p_course_id,points,n,points*100/n,statement_timestamp())
  ON CONFLICT(user_id,course_id) DO UPDATE
   SET user_name=excluded.user_name,score=excluded.score,total=excluded.total,
       percentage=excluded.percentage,updated_at=excluded.updated_at
   WHERE coalesce(public.progress.percentage,0)<=excluded.percentage
     OR NOT EXISTS(SELECT 1 FROM edu.assessment_awards a WHERE a.user_id=me AND a.course_id=p_course_id);
  IF points*100>=70*n THEN
   INSERT INTO edu.assessment_awards(user_id,course_id,course_name,holder_name,score,total)
   VALUES(me,p_course_id,course_title,holder,points,n)
   ON CONFLICT(user_id,course_id) DO NOTHING;
   -- Mirror for existing profile/learning notifications; don't overwrite legacy records or issue duplicates.
   INSERT INTO public.completed_courses(user_id,course_id,course_name,score,total,percentage,completed_at)
   SELECT a.user_id,a.course_id,a.course_name,a.score,a.total,a.score*100/a.total,a.completed_at
   FROM edu.assessment_awards a WHERE a.user_id=me AND a.course_id=p_course_id
   ON CONFLICT(user_id,course_id) DO NOTHING;
   INSERT INTO public.user_achievements(user_id,achievement_id)
   SELECT me,id FROM public.achievements WHERE course_key='course_'||p_course_id::text
   ON CONFLICT(user_id,achievement_id) DO NOTHING;
  END IF;
 END IF;
 winner:=submitted.score*100>=70*submitted.total;
 IF winner THEN
  SELECT a.* INTO cert FROM edu.assessment_awards a WHERE a.user_id=me AND a.course_id=p_course_id;
 END IF;
 RETURN jsonb_build_object('score',submitted.score,'total',submitted.total,
  'percentage',submitted.score*100/submitted.total,'passed',winner,
  'certificate_id',cert.certificate_id);
END $$;

CREATE FUNCTION public.edu_certificates(p_course_id integer DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog
AS $$
DECLARE me uuid:=auth.uid();
BEGIN
 IF me IS NULL OR NOT edu.allowed(me) THEN
  RAISE EXCEPTION 'session_required' USING ERRCODE='42501';
 END IF;
 RETURN (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.completed_at DESC NULLS LAST,x.course_id),'[]'::jsonb)
  FROM (
   SELECT a.course_id,a.course_name,a.holder_name,a.score,a.total,a.score*100/a.total percentage,
     a.completed_at,a.certificate_id
   FROM edu.assessment_awards a WHERE a.user_id=me AND (p_course_id IS NULL OR a.course_id=p_course_id)
   UNION ALL
   SELECT c.course_id,c.course_name,NULL::text,c.score,c.total,c.percentage,c.completed_at,NULL::uuid
   FROM public.completed_courses c WHERE c.user_id=me AND c.percentage>=70
   AND (p_course_id IS NULL OR c.course_id=p_course_id)
   AND NOT EXISTS (SELECT 1 FROM edu.assessment_awards a WHERE a.user_id=me AND a.course_id=c.course_id)
  ) x);
END $$;

REVOKE ALL ON FUNCTION public.edu_assessment_questions(integer),public.edu_assessment_submit(integer,integer,uuid,integer[]),
 public.edu_certificates(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.edu_assessment_questions(integer),public.edu_assessment_submit(integer,integer,uuid,integer[]),
 public.edu_certificates(integer) TO authenticated;

-- The approved moderation RPC already guards access and audits viewing. Its historical rows
-- do not become verified by virtue of access. Keep existing result fields compatible.
DO $$
DECLARE fn regprocedure:=to_regprocedure('public.edu_admin_moderation_profile(uuid)'); old text; new text;
BEGIN
 IF fn IS NULL THEN RETURN; END IF;
 old:=pg_get_functiondef(fn);
 new:=replace(old,
  'SELECT cc.course_id,cc.course_name,cc.percentage,cc.completed_at FROM public.completed_courses cc',
  'SELECT cc.course_id,coalesce(av.course_name,cc.course_name) course_name,
    coalesce(av.score*100/av.total,cc.percentage) percentage,
    coalesce(av.completed_at,cc.completed_at) completed_at,(av.certificate_id IS NOT NULL) verified
   FROM public.completed_courses cc LEFT JOIN edu.assessment_awards av USING(user_id,course_id)');
 IF new=old THEN RAISE EXCEPTION 'Unexpected admin profile certificate query; review migration'; END IF;
 EXECUTE new;
END $$;

NOTIFY pgrst,'reload schema';

