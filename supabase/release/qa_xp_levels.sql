-- XP derives exclusively from server-issued evidence. Never award from browser actions.
CREATE TABLE edu.xp_ledger (
 person uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 source text NOT NULL CHECK (source IN ('course','defense','contest')),
 evidence text NOT NULL CHECK (length(evidence) BETWEEN 1 AND 40),
 points integer NOT NULL CHECK (points BETWEEN 1 AND 1000),
 placement integer,
 earned_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 PRIMARY KEY (person, source, evidence),
 CHECK (CASE WHEN source='contest' THEN coalesce(placement BETWEEN 1 AND 3,false) ELSE placement IS NULL END)
);
CREATE INDEX edu_xp_recent ON edu.xp_ledger(person, earned_at DESC, source, evidence);
ALTER TABLE edu.xp_ledger ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE edu.xp_ledger FROM PUBLIC, anon, authenticated;

CREATE FUNCTION edu.xp_record_course_pass() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO edu.xp_ledger(person, source, evidence, points, earned_at)
 VALUES(NEW.user_id,'course',NEW.course_id::text,40,NEW.completed_at)
 ON CONFLICT (person,source,evidence) DO NOTHING;
 RETURN NEW;
END $$;

-- Backfill official, server-scored exams only; legacy completions do not mint XP.
CREATE TRIGGER edu_xp_course_award AFTER INSERT ON edu.assessment_awards
 FOR EACH ROW EXECUTE FUNCTION edu.xp_record_course_pass();
INSERT INTO edu.xp_ledger(person, source, evidence, points, earned_at)
 SELECT user_id,'course',course_id::text,40,completed_at FROM edu.assessment_awards
 ON CONFLICT (person,source,evidence) DO NOTHING;

CREATE FUNCTION edu.xp_record_defense() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.graded IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.graded IS NOT NULL THEN RETURN NEW; END IF;
 END IF;
 INSERT INTO edu.xp_ledger(person, source, evidence, points, earned_at)
 SELECT p.owner_id,'defense',NEW.project::text,30,NEW.graded
 FROM public.projects p WHERE p.id=NEW.project AND edu.allowed(p.owner_id)
 ON CONFLICT (person,source,evidence) DO NOTHING;
 RETURN NEW;
END $$;
-- No defense backfill: earlier project owners cannot be proven from the grading row.
CREATE TRIGGER edu_xp_defense_award AFTER INSERT OR UPDATE OF graded ON edu.defense_plans
 FOR EACH ROW EXECUTE FUNCTION edu.xp_record_defense();

-- Internal contract: trusted contest publication calls this only for the best published rank
-- of each recipient. This helper and its append-only ledger are not exposed to API roles.
CREATE FUNCTION edu.xp_contest_award(p_person uuid,p_season uuid,p_place integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE reward integer := CASE p_place WHEN 1 THEN 150 WHEN 2 THEN 100 WHEN 3 THEN 60 END;
BEGIN
 IF p_person IS NULL OR p_season IS NULL OR reward IS NULL THEN
  RAISE EXCEPTION 'Invalid podium award' USING ERRCODE='22023';
 END IF;
 IF edu.allowed(p_person) IS NOT TRUE THEN RETURN false; END IF;
 INSERT INTO edu.xp_ledger(person,source,evidence,points,placement)
 VALUES(p_person,'contest',p_season::text,reward,p_place)
 ON CONFLICT (person,source,evidence) DO NOTHING;
 RETURN FOUND;
END $$;

CREATE FUNCTION public.edu_my_xp() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE me uuid := auth.uid(); xp_total bigint; recent jsonb; badges jsonb;
BEGIN
 IF me IS NULL OR edu.allowed(me) IS NOT TRUE THEN
  RAISE EXCEPTION 'Active account required' USING ERRCODE='42501';
 END IF;
 SELECT coalesce(sum(points),0) INTO xp_total FROM edu.xp_ledger WHERE person=me;
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'source',q.source,'points',q.points,'placement',q.placement,'earned_at',q.earned_at
 ) ORDER BY q.earned_at DESC,q.source,q.evidence),'[]'::jsonb) INTO recent
 FROM (SELECT source,evidence,points,placement,earned_at FROM edu.xp_ledger
       WHERE person=me ORDER BY earned_at DESC,source,evidence LIMIT 12) q;
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'code',CASE q.placement WHEN 1 THEN 'contest_first' WHEN 2 THEN 'contest_second' ELSE 'contest_third' END,
  'placement',q.placement,'earned_at',q.earned_at
 ) ORDER BY q.earned_at DESC,q.evidence),'[]'::jsonb) INTO badges
 FROM (SELECT evidence,placement,earned_at FROM edu.xp_ledger WHERE person=me AND source='contest'
       ORDER BY earned_at DESC,evidence LIMIT 24) q;
 RETURN jsonb_build_object('total_xp',xp_total,'level',1+xp_total/100,
   'level_xp',xp_total%100,'next_level_xp',100,'xp_to_next',100-xp_total%100,
   'recent',recent,'achievements',badges);
END $$;

REVOKE ALL ON FUNCTION edu.xp_record_course_pass(),edu.xp_record_defense(),
 edu.xp_contest_award(uuid,uuid,integer),public.edu_my_xp() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.edu_my_xp() TO authenticated;
NOTIFY pgrst, 'reload schema';

