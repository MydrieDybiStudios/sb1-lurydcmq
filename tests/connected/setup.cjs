const fs = require('fs'),
  { PGlite } = require('@electric-sql/pglite');
module.exports = async (bare=false) => {
  const db = new PGlite();
  const [a, b, c, g] = Array.from({ length: 4 }, () => crypto.randomUUID());
  await db.exec(`create role authenticated;create role anon;create role service_role;create schema auth;create schema storage;
create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text);
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated;
grant insert,select on storage.objects to authenticated;
create policy permissive on storage.objects for all using(true) with check(true);
create table auth.users(id uuid primary key, banned_until timestamptz,deleted_at timestamptz);
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
create function public.is_admin() returns boolean language sql as $$select auth.uid()='${a}'$$;
create table profiles(id uuid primary key,first_name text,last_name text,class_num int,class_range text,avatar_url text,direction text,updated_at timestamptz);
create table projects(id uuid primary key,owner_id uuid,title text,description text);
create table project_members(project_id uuid,user_id uuid,role text,primary key(project_id,user_id));
create table project_tasks(project_id uuid,assigned_to uuid,status text);
create table project_files(project_id uuid);
create table project_comments(project_id uuid,user_id uuid,id uuid primary key default gen_random_uuid(),content text,created_at timestamptz default now());
grant usage on schema auth to authenticated;
grant select,insert,delete on project_comments,project_files,project_tasks,project_members,profiles to authenticated;
do $$ declare t text;begin foreach t in array array['project_members','project_files','project_tasks','project_comments','profiles'] loop execute format('create policy legacy on public.%I for all using(true) with check(true)',t); end loop;end $$;
insert into auth.users(id) values ('${a}'),('${b}'),('${c}');
insert into profiles(id) select id from auth.users;
insert into projects(id,owner_id,title) values('${g}','${a}','Проверка команды');`);
  if(bare===true)return {db,a,b};
  if(bare==='release'){
    for(const table of ['profiles','projects','project_tasks','project_files','project_comments','project_members'])
      await db.exec('alter table '+table+' enable row level security');
    await db.exec('create publication supabase_realtime;grant select on projects to authenticated;create policy legacy_projects on projects for select using(true)');
    await require('./baseline.cjs')(db,a);
    await db.exec(fs.readFileSync('supabase/release/edu.sql','utf8'));
    await db.exec(fs.readFileSync('supabase/release/202612170003_team.sql','utf8'));
  }else{
  await db.exec(fs.readFileSync('supabase/drafts/connected.sql', 'utf8'));
  await db.exec(fs.readFileSync('supabase/drafts/project_access.sql', 'utf8'));
  await db.exec(fs.readFileSync('supabase/drafts/media.sql', 'utf8'));
  }
  const set = async (uid) => db.exec("reset role;set test.uid='" + uid + "';set role authenticated;");
  const rpc = async (op, args = {}) =>
    (await db.query('select edu_api($1,$2) as res', [op, JSON.stringify(args)])).rows[0].res;
  const save = (handle) =>
    rpc('save', {
      handle,
      bio: '',
      interests: '',
      first_name: handle,
      last_name: '',
      class_num: 1,
      class_range: '1-8',
      messages: true,
      discover: false,
      invites: true,
      alerts: true,
    });

  return { a, b, c, g, db, set, rpc, save };
};
