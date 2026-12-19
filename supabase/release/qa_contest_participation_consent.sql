-- Document the contest workflow acknowledgement separately from gallery permissions.
create table if not exists edu.contest_participation_receipts(
 entry uuid not null references edu.contest_entries(id) on delete cascade,
 actor uuid not null references auth.users(id) on delete cascade,
 rules_version text not null,
 accepted_at timestamptz not null default clock_timestamp(),
 primary key(entry,rules_version)
);
alter table edu.contest_participation_receipts enable row level security;
revoke all on edu.contest_participation_receipts from public,anon,authenticated;
do $patch$
declare prior text; marker text:= $m$return edu.contest_dispatch_jury(operation,jsonb_set(payload,'{publish_consent}','true'::jsonb,true));$m$;
 replacement text:= $r$
   if payload->>'rules_version' is distinct from 'edu-contest-2026-12-v1'
      or payload->'rules_accepted' is distinct from 'true'::jsonb
   then raise exception 'contest_rules_required' using errcode='22023'; end if;
   declare
     submitted_entry jsonb;
   begin
     submitted_entry:=edu.contest_dispatch_jury(operation,jsonb_set(payload,'{publish_consent}','true'::jsonb,true));
     insert into edu.contest_participation_receipts(entry,actor,rules_version)
     values ((submitted_entry->>'id')::uuid,me,'edu-contest-2026-12-v1')
     on conflict(entry,rules_version) do nothing;
     return submitted_entry;
   end;
 $r$;
begin
 select pg_get_functiondef('public.edu_competition(text,jsonb)'::regprocedure) into strict prior;
 if strpos(prior,'contest_rules_required')>0 then return; end if;
 if strpos(prior,marker)=0 or (length(prior)-length(replace(prior,marker,'')))/length(marker)<>1
 then raise exception 'Missing stable contest submission anchor'; end if;
 execute replace(prior,marker,replacement);
end $patch$;
