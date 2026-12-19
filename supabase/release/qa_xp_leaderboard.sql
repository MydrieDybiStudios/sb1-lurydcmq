-- Separate affirmative consent for the account-only study scoreboard.
CREATE TABLE edu.xp_leaderboard_optins (
 person uuid PRIMARY KEY REFERENCES edu.people(uid) ON DELETE CASCADE,
 handle text NOT NULL CHECK (handle ~ '^[a-z0-9_]{3,24}$')
);
ALTER TABLE edu.xp_leaderboard_optins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE edu.xp_leaderboard_optins FROM PUBLIC,anon,authenticated;

-- Disabling discovery or changing a handle invalidates the previous consent permanently.
CREATE FUNCTION edu.xp_drop_stale_leaderboard_consent() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT NEW.discover OR NEW.handle IS DISTINCT FROM OLD.handle THEN
  DELETE FROM edu.xp_leaderboard_optins WHERE person=NEW.uid;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION edu.xp_drop_stale_leaderboard_consent() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER edu_xp_reset_leaderboard_consent AFTER UPDATE OF discover,handle ON edu.people
 FOR EACH ROW EXECUTE FUNCTION edu.xp_drop_stale_leaderboard_consent();

CREATE FUNCTION public.edu_xp_leaderboard() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE me uuid := auth.uid(); my_handle text; included boolean; results jsonb;
BEGIN
 IF me IS NULL OR edu.allowed(me) IS NOT TRUE THEN
  RAISE EXCEPTION 'Active account required' USING ERRCODE='42501';
 END IF;
 SELECT handle INTO my_handle FROM edu.people WHERE uid=me AND discover AND handle IS NOT NULL;
 SELECT EXISTS (SELECT 1 FROM edu.xp_leaderboard_optins WHERE person=me AND handle=my_handle) INTO included;

 WITH totals AS (
  SELECT p.uid AS person,p.handle, sum(x.points) AS points
  FROM edu.xp_leaderboard_optins o
  JOIN edu.people p ON p.uid=o.person AND p.handle=o.handle AND p.discover
  JOIN edu.xp_ledger x ON x.person=p.uid AND x.source IN ('course','achievement')
  WHERE edu.allowed(p.uid)
  GROUP BY p.uid,p.handle
 ), ranked AS (
  SELECT rank() OVER (ORDER BY points DESC) AS place,handle,points,person=me AS is_me
  FROM totals ORDER BY points DESC,handle LIMIT 50
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('place',place,'handle',handle,'points',points,'is_me',is_me)
        ORDER BY points DESC,handle),'[]'::jsonb) INTO results FROM ranked;
 RETURN jsonb_build_object('can_opt_in',my_handle IS NOT NULL,'joined',included,'rows',results);
END $$;

CREATE FUNCTION public.edu_set_xp_leaderboard(p_visible boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE me uuid := auth.uid(); my_handle text;
BEGIN
 IF me IS NULL OR edu.allowed(me) IS NOT TRUE THEN
  RAISE EXCEPTION 'Active account required' USING ERRCODE='42501';
 END IF;
 IF p_visible IS NULL THEN RAISE EXCEPTION 'Visibility choice required' USING ERRCODE='22023'; END IF;
 SELECT handle INTO my_handle FROM edu.people WHERE uid=me AND discover AND handle IS NOT NULL FOR UPDATE;
 IF p_visible AND my_handle IS NULL THEN
  RAISE EXCEPTION 'Discoverable handle required' USING ERRCODE='22023';
 END IF;
 IF p_visible THEN
  INSERT INTO edu.xp_leaderboard_optins(person,handle) VALUES(me,my_handle)
  ON CONFLICT(person) DO UPDATE SET handle=excluded.handle;
 ELSE
  DELETE FROM edu.xp_leaderboard_optins WHERE person=me;
 END IF;
 RETURN public.edu_xp_leaderboard();
END $$;

REVOKE ALL ON FUNCTION public.edu_xp_leaderboard(),public.edu_set_xp_leaderboard(boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.edu_xp_leaderboard(),public.edu_set_xp_leaderboard(boolean) TO authenticated;
NOTIFY pgrst, 'reload schema';

