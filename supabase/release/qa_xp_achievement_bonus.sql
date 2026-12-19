-- Award a configured course achievement exactly once from an authoritative assessment.
-- Legacy/client badge rows are never used as evidence; an existing podium reward is not doubled.
ALTER TABLE edu.xp_ledger DROP CONSTRAINT xp_ledger_source_check;
ALTER TABLE edu.xp_ledger ADD CONSTRAINT xp_ledger_source_check
 CHECK (source IN ('course','defense','contest','achievement'));

CREATE FUNCTION edu.xp_record_course_achievement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS (SELECT 1 FROM public.achievements WHERE course_key='course_' || NEW.course_id::text) THEN
  INSERT INTO edu.xp_ledger(person,source,evidence,points,earned_at)
  VALUES(NEW.user_id,'achievement',NEW.course_id::text,10,NEW.completed_at)
  ON CONFLICT(person,source,evidence) DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION edu.xp_record_course_achievement() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER edu_xp_course_achievement AFTER INSERT ON edu.assessment_awards
 FOR EACH ROW EXECUTE FUNCTION edu.xp_record_course_achievement();

-- A deployed official assessment may predate the XP bonus; backfill only its trusted award.
INSERT INTO edu.xp_ledger(person,source,evidence,points,earned_at)
 SELECT a.user_id,'achievement',a.course_id::text,10,a.completed_at
 FROM edu.assessment_awards a
 WHERE EXISTS (SELECT 1 FROM public.achievements b WHERE b.course_key='course_' || a.course_id::text)
 ON CONFLICT(person,source,evidence) DO NOTHING;

