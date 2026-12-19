-- Project cover metadata. Existing edu-private/project policies retain authorization on bytes.
begin;
create table if not exists edu.project_covers(
  project_id uuid primary key references public.projects(id) on delete cascade,
  path text not null,
  updated_at timestamptz not null default now()
);
alter table edu.project_covers enable row level security;
revoke all on edu.project_covers from public,anon,authenticated;

create or replace function public.edu_project_cover_get(p_project_id uuid)
returns text language plpgsql stable security definer set search_path=pg_catalog as $$
begin
  if edu.allowed(auth.uid()) is not true or public.edu_project_access(p_project_id) is not true then
    return null;
  end if;
  return (select pc.path from edu.project_covers pc where pc.project_id=p_project_id);
end $$;

create or replace function public.edu_project_cover_set(p_project_id uuid,p_path text)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare actor uuid:=auth.uid();
begin
  if actor is null or edu.allowed(actor) is not true or not exists (select
    from public.projects p where p.id=p_project_id and p.owner_id=actor) then
    raise exception 'project owner required' using errcode='42501';
  end if;
  if p_path is null or p_path !~ ('^project/'||p_project_id::text||'/'||actor::text||
   '_[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}[.]webp$')
   or not exists (select from storage.objects so where so.bucket_id='edu-private' and so.name=p_path) then
    raise exception 'invalid cover' using errcode='22023';
  end if;
  insert into edu.project_covers(project_id,path) values(p_project_id,p_path)
    on conflict (project_id) do update set path=excluded.path,updated_at=now();
end $$;

revoke all on function public.edu_project_cover_get(uuid), public.edu_project_cover_set(uuid,text) from public,anon,authenticated;
grant execute on function public.edu_project_cover_get(uuid), public.edu_project_cover_set(uuid,text) to authenticated;
commit;

