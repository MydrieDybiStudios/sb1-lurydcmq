const fs=require('node:fs')
async function prepare(db,a){
  await db.exec(`
    create table if not exists courses(id int primary key);
    create table events(id uuid primary key, title text not null default 'fixture', status text, start_time timestamptz,
      registration_deadline timestamptz, max_participants integer, current_participants integer default 0);
    create table event_registrations(event_id uuid not null references events(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, unique(event_id,user_id));
    alter table profiles add column role text default 'user';
    update profiles set role='admin' where id='${a}';
    create or replace function public.is_admin() returns boolean language plpgsql security definer as $$
      begin return exists(select from profiles where id=auth.uid() and role='admin');end $$;
    alter table project_members add constraint project_members_role_check check(role in ('owner','member','viewer'));
    grant all on courses,events to anon,authenticated;
    grant update on profiles to authenticated;
    create policy event_writes on events for all to authenticated using(true);
    insert into courses(id) values (1);
    insert into events(id) values ('00000000-0000-4000-8000-000000000001');
  `)
}
module.exports=async (db,a)=>{
  await prepare(db,a)
  await db.exec(fs.readFileSync('supabase/release/202612170001_guard.sql','utf8'))
}

module.exports.prepare=prepare
