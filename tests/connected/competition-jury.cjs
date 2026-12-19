const assert=require('node:assert/strict'),fs=require('node:fs'),{PGlite}=require('@electric-sql/pglite');
(async()=>{
 const db=new PGlite();
 const ids=Array.from({length:13},()=>crypto.randomUUID());
 const [admin,owner,judgeA,judgeB,outsider,p1,p2,p3,p4,p5,f1,f2,p6]=ids;
 const set=who=>db.exec("reset role; set qa.uid='"+who+"'; set role authenticated;");
 const rpc=async(op,p={})=>(await db.query('select public.edu_competition($1,$2) as result',[op,JSON.stringify(p)])).rows[0].result;
 try{
 await db.exec(`
 create role authenticated; create role anon; create role service_role; create schema auth; create schema storage; create schema edu;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('qa.uid',true),'')::uuid$$;
 create function public.is_admin() returns boolean language sql as $$select auth.uid()='${admin}'$$;
 create function edu.allowed(uuid) returns boolean language sql as $$select $1 is not null$$;
 create function edu.project_publication_ready(uuid,text default null) returns boolean language sql as $$select false$$;
 create table auth.users(id uuid primary key);
 create table public.projects(id uuid primary key,owner_id uuid,title text);
 create table public.project_members(project_id uuid,user_id uuid,role text);
 create table public.project_files(id uuid primary key,project_id uuid,file_name text,file_url text);
 create table edu.project_defense(project uuid primary key,state text);
 create table edu.defense_plans(project uuid primary key,graded timestamptz,earned int,maximum int);
 create table edu.people(uid uuid primary key,discover boolean,messages boolean,handle text);
 create table edu.blocks(uid uuid,target uuid);
 create table edu.notes(uid uuid,title text,link text);
 create table edu.audit(actor uuid,target uuid,action text,reason text);
 create table edu.xp_spy(person uuid,season uuid,place int,primary key(person,season));
 create function edu.xp_contest_award(uuid,uuid,int) returns boolean language plpgsql as $$
 begin insert into edu.xp_spy values($1,$2,$3); return true; end $$;
 create table storage.objects(bucket_id text,name text);
 create function storage.allow_only_operation(text) returns boolean language sql as $$select current_setting('qa.storage',true)=$1$$;
 create function public.edu_media_access(text,boolean) returns boolean language sql as $$select false$$;
 create function edu.can_download_defense_file(text) returns boolean language sql as $$select false$$;
 alter table storage.objects enable row level security;
 create policy edu_guard_read on storage.objects as restrictive for select using(false);
 grant usage on schema storage,edu,auth to authenticated;
 grant select on storage.objects to authenticated;
 insert into auth.users values('${admin}'),('${owner}'),('${judgeA}'),('${judgeB}'),('${outsider}');
 insert into public.projects values('${p1}','${owner}','Geological model one'),('${p2}','${owner}','Geological model two'),
 ('${p3}','${owner}','Geological model three'),('${p4}','${owner}','Geological model four'),
 ('${p5}','${owner}','Geological model five'),('${p6}','${judgeA}','Juror team project');
 insert into public.project_members values('${p1}','${judgeA}','member');
 insert into edu.people values('${judgeA}',false,false,'jury_alpha'),('${judgeB}',false,false,'jury_beta'),('${admin}',false,false,'jury_admin');
 insert into public.project_files values('${f1}','${p1}','Report.pdf','project/${p1}/deadbeef.pdf'),
 ('${f2}','${p1}','Private counterpart.pdf','project/${p1}/aaaaaa.pdf');
 insert into storage.objects values('edu-private','project/${p1}/deadbeef.pdf'),('edu-private','project/${p1}/aaaaaa.pdf');
 `);
 await db.exec(fs.readFileSync('supabase/release/qa_project_competitions.sql','utf8'));
 await set(admin);
 const now=Date.now();
 const seasonArgs={title:'Testing season',description:'Testing the season without leaking files',opens_at:new Date(now-3600000).toISOString(),closes_at:new Date(now+3600000).toISOString(),rubric:[{title:'Quality',max:10}]};
 const season=await rpc('season_create',seasonArgs), sid=season.id;
 const second=(await rpc('season_create',{...seasonArgs,title:'Second season'})).id;
 const p={season_id:sid,project_id:p1,goal:'Synthetic private project goal',contact_url:'https://t.me/jury_fixture',material_ids:[f1],publish_consent:true};
 await set(owner);const legacy=await rpc('submit',p);
 await db.exec('reset role;');
 await db.exec(fs.readFileSync('supabase/release/qa_competition_jury.sql','utf8'));
 const detail=()=>rpc('detail',{season_id:sid});
 const review=entry=>rpc('review',{submission_id:entry.id,expected_revision:entry.revision,decision:'score',scores:[10],comment:'Valid detailed test review'});
 const canSee=async(op)=>{
   await db.query("select set_config('qa.storage',$1,false)",[op]);
   return (await db.query('select name from storage.objects order by name')).rows.map(x=>x.name);
 };
 await set(outsider);
 await assert.rejects(rpc('jury_appoint',{season_id:sid,handle:'jury_alpha'}),{code:'42501'});
 assert.deepEqual(await rpc('jury_list'),[]);
 assert.deepEqual((await detail()).review_queue,[]);
 await assert.rejects(review(legacy),{code:'42501'});
 await assert.rejects(db.query("select edu.contest_dispatch_v1('detail','{}')"),{code:'42501'});
 await set(admin);
 assert.equal((await detail()).review_queue[0].assignment_state,'waiting');
 assert.deepEqual(await rpc('assign_pending',{season_id:sid}),{assigned:0,waiting:1});
 await assert.rejects(review(legacy),{code:'42501'});
 await rpc('jury_appoint',{season_id:sid,handle:'jury_alpha'});
 await rpc('jury_appoint',{season_id:sid,handle:'@jury_beta'});
 let d=await detail();assert.deepEqual(d.jury.map(x=>x.assigned_count),[0,0]);
 assert.deepEqual(await rpc('assign_pending',{season_id:sid}),{assigned:1,waiting:0});
 assert.deepEqual(await rpc('assign_pending',{season_id:sid}),{assigned:0,waiting:0});
 d=await detail();assert.equal(d.review_queue[0].can_review,false);
 assert.equal(d.review_queue[0].contact_url,undefined);assert.equal(d.review_queue[0].goal,undefined);
 assert.deepEqual(d.review_queue[0].materials,[]);
 await set(judgeA);
 assert.deepEqual((await rpc('jury_list')).map(s=>s.id),[sid]);
 assert.equal((await rpc('detail',{season_id:second})).can_judge,false);
 assert.deepEqual((await detail()).review_queue,[]);
 await assert.rejects(review(legacy),{code:'42501'});
 assert.deepEqual(await canSee('storage.object.get_authenticated'),[]);
 await set(judgeB);
 d=await detail();assert.equal(d.can_manage,false);assert.equal(d.can_judge,true);assert.equal(d.review_queue[0].can_review,true);
 assert.equal(d.review_queue[0].contact_url,p.contact_url);
 assert.deepEqual(await canSee('storage.object.get_authenticated'),['project/'+p1+'/deadbeef.pdf']);
 assert.deepEqual(await canSee('storage.object.list'),[]);
 await assert.rejects(rpc('publish',{season_id:sid}),{code:'42501'});
 await review(legacy);assert.deepEqual(await canSee('storage.object.get_authenticated'),[]);
 assert.equal((await detail()).review_queue[0].contact_url,null);
 await set(owner);
 for(const project_id of [p2,p3,p4,p5])await rpc('submit',{...p,project_id,material_ids:[]});
 await set(judgeA);const own=await rpc('submit',{...p,project_id:p6,material_ids:[]});
 await assert.rejects(review(own),{code:'42501'});
 await set(admin);
 d=await detail();
 assert.equal(d.jury.reduce((sum,j)=>sum+j.assigned_count,0),6);
 assert.ok(Math.abs(d.jury[0].assigned_count-d.jury[1].assigned_count)<=2);
 const before=d.jury.map(x=>x.assigned_count);
 assert.deepEqual(await rpc('assign_pending',{season_id:sid}),{assigned:0,waiting:0});
 assert.deepEqual((await detail()).jury.map(x=>x.assigned_count),before);
 await rpc('jury_revoke',{season_id:sid,handle:'jury_beta'});
 await set(judgeB);assert.deepEqual(await rpc('jury_list'),[]);
 await set(admin);
 assert.ok((await detail()).review_queue.some(x=>x.assignment_state==='waiting'));
 const rerun=await rpc('assign_pending',{season_id:sid});
 assert.ok(rerun.assigned>0);
 assert.ok(rerun.waiting>=1); // judgeA cannot judge own entry, no eligible assigned judge.
 await db.exec('reset role');
 const hist=(await db.query('select person from edu.contest_assignments where entry=$1',[legacy.id])).rows[0];
 assert.equal(hist.person,judgeB); // decided assignments do not move on revoke.
 console.log('Contest jury: legacy entry conserved; safe queue, seasonal role, scoped files, fair least-load assignment, review lock and waiting/revocation verified.');
 } finally{await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1;});

