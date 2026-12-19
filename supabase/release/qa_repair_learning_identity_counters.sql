-- Repairs identity counters after a stage data import, without modifying records.
DO $repair$
DECLARE table_name text; seq regclass; highest bigint; cursor_value bigint; called boolean; step bigint; safe_next bigint; current_next bigint;
BEGIN
 LOCK TABLE public.achievements,public.progress,public.user_achievements IN SHARE ROW EXCLUSIVE MODE;
 FOREACH table_name IN ARRAY ARRAY['achievements','progress','user_achievements'] LOOP
  seq:=pg_get_serial_sequence(format('public.%I',table_name),'id');
  IF seq IS NULL THEN RAISE EXCEPTION 'No identity sequence for %',table_name; END IF;
  SELECT seqincrement INTO STRICT step FROM pg_sequence WHERE seqrelid=seq;
  IF step<>1 THEN RAISE EXCEPTION 'Unexpected identity increment for %',table_name; END IF;
  EXECUTE format('SELECT max(id) FROM public.%I',table_name) INTO highest;
  EXECUTE format('SELECT last_value,is_called FROM %s',seq) INTO cursor_value,called;
  current_next:=cursor_value+(case when called then 1 else 0 end);
  safe_next:=greatest(current_next,coalesce(highest,0)+1);
  IF safe_next > current_next THEN
   EXECUTE format('ALTER SEQUENCE %s RESTART WITH %s',seq,safe_next);
  END IF;
 END LOOP;
END; $repair$;
