const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const {manifest,source,check}=require('./release-manifest.cjs');

async function apply(db,fixtureCompat){
 for(const entry of manifest.order){
  if(entry.scope==='synthetic-only'&&!fixtureCompat)continue;
  assert(!entry.blocked,'unresolved manifest entry: '+entry.file);
  try{await db.exec(source(entry).toString('utf8'));}catch(e){throw new Error(entry.file+': '+e.message,{cause:e});}
 }
}
async function ensureInstall(db,a,b,g){
 const query=async (sql,params=[]) => (await db.query(sql,params)).rows;
 assert(!(await query("select to_regclass('edu_archive_20261214.people') as t"))[0].t);
 assert.deepEqual((await query("select tablename from pg_publication_tables where pubname='supabase_realtime' order by tablename")).map(x=>x.tablename),['edu_legacy_fixture','edu_updates','project_comments']);
 assert.equal((await query("select count(*)::int n from public.courses where id=731 and title='fixture catalog sentinel'"))[0].n,1);
 assert.equal((await query("select count(*)::int n from public.events where id='00000000-0000-4000-8000-000000000001'"))[0].n,1);
 assert.equal((await query("select count(*)::int n from public.profiles"))[0].n,3);
 for(const sign of ['edu_apply_mentor(text,text,boolean)','edu_admin_moderation_profile(uuid)','edu_defense_admin_queue(uuid,integer)','edu_project_cover_get(uuid)','edu_admin_set_handle(uuid,text,text)','edu_defense_progress(uuid)','register_for_event(uuid,uuid)','cancel_registration(uuid,uuid)','edu_assessment_questions(integer)','edu_assessment_submit(integer,integer,uuid,integer[])']){
  assert.equal((await query("select to_regprocedure($1) is not null ok",['public.'+sign]))[0].ok,true,sign);
 }
 await db.exec("set test.uid='"+a+"';set role authenticated");
 const mine=await query("select edu_admin_moderation_profile($1) as info",[b]);
 assert.equal(mine[0].info.id,b);
 const profile=await query("select edu_api('self','{}') as info");
 assert.deepEqual(profile[0].info,{});
 const path='project/'+g+'/'+a+'_'+crypto.randomUUID()+'.webp';
 await query("insert into storage.objects values('edu-private',$1)",[path]);
 await query('select edu_project_cover_set($1,$2)',[g,path]);
 assert.equal((await query('select edu_project_cover_get($1) as p',[g]))[0].p,path);
 await db.exec("set test.uid='"+b+"'");
 assert.equal((await query('select edu_project_cover_get($1) as p',[g]))[0].p,null);
 await assert.rejects(query("select edu_admin_moderation_profile($1)",[a]));
 await db.exec('reset role');
 return path;
}
(async()=>{
 check();
 const {db,a,b}=await require('./setup.cjs')(true);
 try{
  for(const t of ['profiles','projects','project_tasks','project_files','project_comments','project_members']) await db.exec('alter table '+t+' enable row level security');
  await db.exec(`create table public.edu_legacy_fixture(id int primary key);
  create publication supabase_realtime for table public.edu_legacy_fixture;
  grant select on public.projects to authenticated;
  create policy legacy_projects on public.projects for select using(true);
  alter table auth.users add raw_app_meta_data jsonb, add email text, add aud text, add role text;
  create or replace function auth.uid() returns uuid language sql as $$select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),nullif(current_setting('test.uid',true),''))::uuid$$;
  alter table projects add created_at timestamptz default now();
  alter table project_files add id uuid default gen_random_uuid(), add file_name text, add file_url text, add file_size int;
  create function storage.allow_only_operation(op text) returns boolean language sql stable as $$select current_setting('storage.operation',true)=op$$;`);
  await require('./baseline.cjs').prepare(db,a);
  await db.exec("alter table courses add title text, add test jsonb;insert into courses(id,title) values(731,'fixture catalog sentinel')");
  const g=(await db.query('select id from public.projects limit 1')).rows[0].id;
  const snapshot=await db.dumpDataDir('none');
  await apply(db,true);
  const path=await ensureInstall(db,a,b,g);
  await db.exec(require('node:fs').readFileSync('tests/connected/defense-schedule.sql','utf8'));
  const restored=new PGlite({loadDataDir:snapshot});
  try{
   const original=(await restored.query("select to_regprocedure('public.edu_api(text,jsonb)') f,to_regclass('edu.project_covers') covers,(select count(*)::int from public.profiles) profiles")).rows[0];
   assert.deepEqual(original,{f:null,covers:null,profiles:3});
   assert.equal((await restored.query('select count(*)::int n from storage.objects where name=$1',[path])).rows[0].n,0);
   assert.equal((await restored.query("select count(*)::int n from pg_publication_tables where pubname='supabase_realtime' and tablename='edu_legacy_fixture'")).rows[0].n,1);
   await apply(restored,true);
   await ensureInstall(restored,a,b,g);
   await restored.exec(require('node:fs').readFileSync('tests/connected/defense-schedule.sql','utf8'));
  }finally{await restored.close();}
  console.log('Ordered full synthetic candidate applied, snapshot restored independently, and candidate reapplied; access checks passed');
 }finally{await db.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

