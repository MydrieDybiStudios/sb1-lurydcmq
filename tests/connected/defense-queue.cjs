const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const {db,a,b,c,g,set,save,rpc}=await require('./setup.cjs')('release');
 try {
  await db.exec("reset role;alter table profiles add column if not exists role text default 'user';update profiles set role='admin' where id in ('"+a+"','"+b+"');create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=pg_catalog as $$select exists(select from public.profiles where id=auth.uid() and role='admin')$$;create function storage.allow_only_operation(op text) returns boolean language sql stable as $$select current_setting('storage.operation',true)=op$$;alter table public.project_files add column if not exists id uuid default gen_random_uuid(),add column if not exists file_name text,add column if not exists file_url text,add column if not exists file_size int;");
  await db.exec(fs.readFileSync('supabase/release/qa_project_defense_queue.sql','utf8'));
  await set(a); await save('qa_leader'); await set(b); await save('qa_reviewer'); await set(c); await save('qa_outsider');
  const m=crypto.randomUUID(), notAttached=crypto.randomUUID(), outsiderFile=crypto.randomUUID();
  const file='project/'+g+'/'+a+'_'+m+'.pdf', side='project/'+g+'/'+a+'_'+notAttached+'.webp';
  await db.exec('reset role');
  await db.query('insert into public.project_files(project_id,id,file_name,file_url,file_size) values($1,$2,$3,$4,2000),($1,$5,$6,$7,1000)',[g,m,'draft.pdf',file,notAttached,'private.webp',side]);
  await db.query("insert into storage.objects values('edu-private',$1),('edu-private',$2)",[file,side]);
  const queue=async(p=null)=>(await db.query('select edu_defense_admin_queue($1) as q',[p])).rows[0].q;
  const submit=(ids=[m])=>db.query('select edu_submit_defense($1,$2) as j',[g,ids]);
  const decide=(state,reason='Detailed independent review')=>db.query('select edu_defense_admin_decide($1,$2,$3)',[g,state,reason]);
  const canRead=async(path,operation='storage.object.get_authenticated')=>{
   await db.query("select set_config('storage.operation',$1,false)",[operation]);
   return (await db.query('select name from storage.objects where name=$1',[path])).rows.length;
  };
  await set(c);await assert.rejects(queue());await assert.rejects(submit());await assert.rejects(decide('approved'));
  await set(a);await assert.rejects(submit([outsiderFile]));await submit();await assert.rejects(submit());
  assert.equal((await queue()).pending,0);await assert.rejects(decide('approved'));assert(!(await rpc('inbox')).notes.some(x=>x.link.includes('/admin/defenses')));
  await set(b);assert.equal((await queue()).pending,1);assert.equal((await queue(g)).detail.materials[0].file_url,file);
  assert.equal((await rpc('inbox')).notes.filter(x=>x.link==='/admin/defenses?project='+g).length,1);
  assert.equal(await canRead(file),1);assert.equal(await canRead(side),0);assert.equal(await canRead(file,'storage.object.sign'),0);
  assert.equal(await canRead(file,'storage.object.list'),0);
  await assert.rejects(decide('approved','short'));await decide('revision');assert.equal((await queue()).pending,0);assert.equal(await canRead(file),0);
  await set(a);assert((await rpc('inbox')).notes.some(x=>x.link==='/projects/'+g+'?tab=defense'));
  assert.deepEqual((await db.query('select edu_defense_materials($1) as ids',[g])).rows[0].ids,[m]);
  await submit([notAttached]); await set(b);assert.equal((await queue(g)).detail.materials[0].id,notAttached);assert.equal(await canRead(file),0);
  await decide('approved');await assert.rejects(decide('approved'));assert.equal((await queue(g)).detail.state,'approved');
  await set(c);await assert.rejects(db.query('select edu_defense_materials($1)',[g]));assert.equal(await canRead(side),0);
  await db.exec('reset role');
  const history=(await db.query("select kind from edu.project_activity where project=$1 and kind in ('submitted','revision','approved') order by id",[g])).rows.map(x=>x.kind);
  assert.deepEqual(history,['submitted','revision','submitted','approved']);
  const audit=(await db.query("select action from edu.audit where action like 'defense_%' order by id")).rows.map(x=>x.action);
  assert.deepEqual(audit,['defense_revision','defense_approved']);
  console.log('Offline defense: material scope, admin queue, no duplicate submit, independent decision, notifications, private downloads, history and audit passed');
 } finally {await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
