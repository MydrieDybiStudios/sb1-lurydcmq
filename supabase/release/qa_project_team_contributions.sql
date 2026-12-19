-- Requires edu.sql. A project contribution is a label, never an authorization role.
create table edu.project_contributions (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 60 and label !~ '[[:cntrl:]]'),
  primary key (project_id, user_id)
);
alter table edu.project_contributions enable row level security;
revoke all on edu.project_contributions from public, anon, authenticated;

create function public.edu_team_contributions(pid uuid)
returns table(user_id uuid, label text, assignable boolean)
language sql stable security definer set search_path = pg_catalog as $$
  select m.user_id, c.label, edu.allowed(m.user_id)
  from public.project_members m
  left join edu.project_contributions c on c.project_id=m.project_id and c.user_id=m.user_id
  where m.project_id=pid and public.edu_project_access(pid)
$$;

create function public.edu_set_team_contribution(pid uuid, contribution text)
returns text language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor uuid := auth.uid();
  cleaned text := btrim(coalesce(contribution,''));
begin
  if not edu.allowed(actor) then raise exception using errcode='42501', message='team_contribution_denied'; end if;
  -- Hold the membership through the write; a leave cannot commit between check and upsert.
  perform 1 from public.project_members m where project_id=pid and user_id=actor for key share;
  if not found then raise exception using errcode='42501', message='team_contribution_denied'; end if;
  if char_length(cleaned)>60 or cleaned ~ '[[:cntrl:]]' then
    raise exception using errcode='22023', message='team_contribution_invalid';
  end if;
  if cleaned='' then
    delete from edu.project_contributions where project_id=pid and user_id=actor;
    return null;
  end if;
  insert into edu.project_contributions(project_id,user_id,label) values(pid,actor,cleaned)
    on conflict(project_id,user_id) do update set label=excluded.label;
  return cleaned;
end $$;

create function edu.clear_team_contribution()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  delete from edu.project_contributions where project_id=old.project_id and user_id=old.user_id;
  return old;
end $$;
create trigger edu_clear_team_contribution after delete on public.project_members
  for each row execute function edu.clear_team_contribution();

alter table public.project_tasks add column edu_assigned_by uuid;

-- Leave status-only updates to their existing RLS policies; constrain assignment changes.
-- Owner is the existing task create/edit role in the dashboard, not the contribution label.
create function edu.guard_task_assignment()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  if tg_op='UPDATE' then
    if new.project_id is distinct from old.project_id then
      raise exception using errcode='42501', message='task_project_immutable';
    end if;
    if new.assigned_to is not distinct from old.assigned_to then
      new.edu_assigned_by := old.edu_assigned_by;
      return new;
    end if;
  elsif new.assigned_to is null then
    new.edu_assigned_by := null;
    return new;
  end if;
  if not public.edu_project_access(new.project_id,true) then
    raise exception using errcode='42501', message='task_assignment_owner_only';
  end if;
  if new.assigned_to is not null then
    perform 1 from public.project_members m
      where m.project_id=new.project_id and m.user_id=new.assigned_to for key share;
    if not found or not edu.allowed(new.assigned_to) then
      raise exception using errcode='22023', message='task_assignee_inactive';
    end if;
  end if;
  new.edu_assigned_by := case when new.assigned_to is null then null else auth.uid() end;
  return new;
end $$;
create trigger edu_guard_task_assignment before insert or update on public.project_tasks
  for each row execute function edu.guard_task_assignment();

revoke all on function edu.clear_team_contribution(), edu.guard_task_assignment() from public, anon, authenticated;
revoke all on function public.edu_team_contributions(uuid), public.edu_set_team_contribution(uuid,text) from public, anon, authenticated;
grant execute on function public.edu_team_contributions(uuid), public.edu_set_team_contribution(uuid,text) to authenticated;
notify pgrst, 'reload schema';

