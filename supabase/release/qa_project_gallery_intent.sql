-- A saved publication preference is not consent to release material. Gallery checks never use this table.
create table edu.project_gallery_intents(
 project uuid not null references public.projects(id) on delete cascade,
 actor uuid not null references auth.users(id) on delete cascade,
 title text not null, description text not null, intended boolean not null,
 updated_at timestamptz not null default clock_timestamp(),
 primary key(project,actor)
);
alter table edu.project_gallery_intents enable row level security;
revoke all on edu.project_gallery_intents from public,anon,authenticated;
create function public.edu_project_gallery_intent(pid uuid, intended boolean default null, description text default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $fn$
declare me uuid:=auth.uid(); p public.projects%rowtype; intent edu.project_gallery_intents%rowtype; synopsis text:=btrim(coalesce($3,''));
begin
 if not edu.allowed(me) then raise insufficient_privilege;end if;
 select * into p from public.projects where id=pid;
 if not found or not(p.owner_id=me or exists(select from public.project_members m where m.project_id=pid and m.user_id=me and m.role in ('member','moderator')))
 then raise insufficient_privilege;end if;
 if $2 is not null then
   if $2 and edu.contest_safe_copy(synopsis,1,600) is not true then raise exception 'invalid gallery description' using errcode='22023';end if;
   insert into edu.project_gallery_intents(project,actor,title,description,intended)
   values(pid,me,p.title,left(synopsis,600),$2)
   on conflict(project,actor) do update set title=excluded.title,description=excluded.description,intended=excluded.intended,updated_at=clock_timestamp();
 end if;
 select * into intent from edu.project_gallery_intents v where v.project=pid and v.actor=me and v.title=p.title;
 return jsonb_build_object('intended',coalesce(intent.intended,false),'summary',intent.description,'published',false);
end $fn$;
revoke all on function public.edu_project_gallery_intent(uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.edu_project_gallery_intent(uuid,boolean,text) to authenticated;
