const fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const {a,b,c,db,set,rpc,save}=await require('./setup.cjs')('release');
 try{
  await db.exec(fs.readFileSync('supabase/release/qa_project_cover.sql','utf8'));
  await set(a); await save('creator'); const id=crypto.randomUUID();
  await db.query("select edu_create_project($1,'Тест','')",[id]);
  const get=async()=> (await db.query('select edu_project_cover_get($1) as cover',[id])).rows[0].cover;
  const publish=path=>db.query('select edu_project_cover_set($1,$2)',[id,path]);
  const upload=path=>db.query("insert into storage.objects values('edu-private',$1)",[path]);
  const prefix='project/'+id+'/'+a+'_', first=prefix+crypto.randomUUID()+'.webp',second=prefix+crypto.randomUUID()+'.webp';
  assert.equal(await get(),null);
  await assert.rejects(publish(first));
  await upload(first);await publish(first);assert.equal(await get(),first);
  await set(b);await save('teammate');await set(a);
  await rpc('invite',{kind:'project',name:'teammate',scope:id});await set(b);
  await rpc('answer',{id:(await rpc('inbox')).requests[0].id, action:'accepted'});
  assert.equal(await get(),first);
  assert.equal((await db.query("select count(*)::int n from storage.objects where name=$1",[first])).rows[0].n,1);
  await assert.rejects(publish(first));
  await set(c);assert.equal(await get(),null);
  assert.equal((await db.query("select count(*)::int n from storage.objects where name=$1",[first])).rows[0].n,0);
  await set(a);await upload(second);await publish(second);assert.equal(await get(),second);
  await assert.rejects(publish('personal/'+a+'/cover.webp'));
  console.log('PGlite: selected cover persists; team reads; non-owner cannot replace; outsider cannot read path or object');
 }finally{await db.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
