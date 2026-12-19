-- Staging import compatibility. Applied to ugratest, not UGRA.OIL.
-- Keep guest access closed and never expose another user's registrations.
ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS edu_event_registrations_read_own ON public.event_registrations;
CREATE POLICY edu_event_registrations_read_own ON public.event_registrations
FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
GRANT SELECT ON TABLE public.events, public.event_registrations TO authenticated;
