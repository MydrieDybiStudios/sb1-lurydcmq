const assert=require('node:assert/strict');
const fs=require('node:fs');
const sql=fs.readFileSync('supabase/release/qa_project_consents.sql','utf8');
(async()=>{
 const {db,a,b,c,g,set}=await require('./setup.cjs')('release');
 await db.exec(sql);
 const rpc=async(purpose,action,project=null,version=null,summary=null,draft=null)=>
   (await db.query('select public.edu_project_consent($1,$2,$3,$4,$5,$6) as outcome',[purpose,action,project,version,summary,draft])).rows[0].outcome;
 const root=()=>db.exec('reset role');
 const ready=async(summary=null)=>(await db.query('select edu.project_publication_ready($1,$2) as answer',[g,summary])).rows[0].answer;
 const title='Synthetic existing project';
 const details='Synthetic exact synopsis';
 const create=()=>db.query('select public.edu_create_project($1,$2,$3)',[crypto.randomUUID(),title,null]);
 await set(a);

 assert.equal((await rpc('publication','status',g)).enabled,false);
 await assert.rejects(rpc('publication','prepare',g,null,details),/project_consent_cannot_prepare/);
 await create(); // Existing workflows operate before the document is approved.
 await root();
 assert.equal(await ready(),false);
 await db.exec("set role anon");
 await assert.rejects(rpc('publication','status',g),{code:'42501'});
 await root();
 await db.exec("insert into edu.project_consent_documents values('publication','test-u1','Test publication title','Synthetic document, not an approved policy',now()),('display_rights','test-r1','Test rights title','Synthetic document, not an approved policy',now()); insert into edu.project_consent_config values('publication','test-u1'),('display_rights','test-r1')");
 await set(a);
 await create(); // Publication policy does not gate project creation.
 await assert.rejects(rpc('publication','prepare',g,null,details),/project_consent_cannot_prepare/);
 await root();
 await db.query('insert into edu.project_consent_eligibility(actor,verified_at) values ($1,now()),($2,now()),($3,now())',[a,b,c]);
 await db.query("insert into public.project_members values($1,$2,'member')",[g,b]);
 await set(c);
 await assert.rejects(rpc('publication','status',g),{code:'42501'});
 await set(a);
 const prepared=await rpc('publication','prepare',g,null,details);
 assert.equal(prepared.summary,details);
 const draft=prepared.draft_id;
 assert.ok(draft);
 assert.equal(prepared.ready,false);
 await assert.rejects(rpc('publication','accept',g,'test-u1',null,crypto.randomUUID()),/project_consent_unavailable/);
 assert.equal((await rpc('publication','accept',g,'test-u1',null,draft)).accepted,true);
 assert.equal((await rpc('display_rights','accept',g,'test-r1',null,draft)).accepted,true);
 await set(b);
 assert.equal((await rpc('publication','accept',g,'test-u1',null,draft)).ready,false);
 assert.equal((await rpc('display_rights','accept',g,'test-r1',null,draft)).ready,false); // Existing author roster needs trusted historical verification.
 await root();
 await db.query('insert into edu.project_publication_coverage(project_id) values($1)',[g]);
 assert.equal(await ready(details),true);
 assert.equal(await ready('Unapproved synopsis'),false);
 await db.query('delete from public.project_members where project_id=$1 and user_id=$2',[g,b]);
 await set(b); // A former contributor may still withdraw, preserving authorship.
 assert.equal((await rpc('publication','withdraw',g,null,null,draft)).ready,false);
 await root();
 assert.equal(await ready(details),false);
 await set(a);
 const replacement=(await rpc('publication','prepare',g,null,'Changed synopsis')).draft_id;
 assert.notEqual(replacement,draft);
 await assert.rejects(rpc('publication','accept',g,'test-u1',null,draft),/project_consent_unavailable/);
 await root();
 await assert.rejects(db.exec("update edu.project_consent_documents set body='replaced' where purpose='publication'"),/project_consent_document_immutable/);
 await db.close();
 console.log('Project consent: default off, version + eligibility gates, author attribution on departure, exact synopsis, separate grants and withdrawal passed');
})().catch(e=>{console.error(e);process.exitCode=1;});