const assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const {db,a,b,c,set,save}=await require('./setup.cjs')('release');
 try {
  await db.exec("alter table auth.users add raw_app_meta_data jsonb;alter table public.profiles add column if not exists role text default 'user';alter table public.courses add column if not exists title text;update public.profiles set role='admin' where id in ('"+a+"','"+b+"');create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=pg_catalog as $$select exists(select from public.profiles where id=auth.uid() and role='admin')$$;create function storage.allow_only_operation(op text) returns boolean language sql stable as $$select current_setting('storage.operation',true)=op$$;");
  for(const file of ['qa_edu_save_create_missing_self_profile','qa_admin_username_moderation','qa_accepted_chat_request_link','qa_learning_profile_compatibility','qa_notification_sources_reactions_admin_audit','qa_consent_based_participant_profile','qa_review_author_moderation_and_achievements','qa_chat_private_avatar_visibility','qa_mentor_profiles_moderation','qa_profile_inspection_download_only','qa_mentor_admin_dashboard']) await db.exec(fs.readFileSync('supabase/release/'+file+'.sql','utf8'));
  await set(b);await save('legacy_admin');await db.query("select edu_apply_mentor('Учебный центр QA','teacher',true)");
  await set(c);await save('verified_candidate');await db.query("select edu_apply_mentor('Учебный центр QA','teacher',true)");
  await set(a);await save('approving_admin');await db.query("select edu_admin_review_mentor($1,true,'Legacy approved by QA')",[b]);
  await db.exec('reset role');await db.exec(fs.readFileSync('supabase/release/qa_mentor_affiliation.sql','utf8'));
  const status=async()=> (await db.query('select edu_mentor_affiliation_status() as data')).rows[0].data;
  const proof=async uid=>(await db.query('select edu_mentor_affiliation_review_details($1) as data',[uid])).rows[0].data;
  const decision=async (uid,method,note,rev)=>(await db.query("select edu_review_mentor_affiliation($1,true,'QA recorded decision',$2,$3,$4) as data",[uid,method,note,rev])).rows[0].data;
  const apply=async (address,link=null)=>(await db.query("select edu_submit_mentor_affiliation('Учебный центр QA','teacher',true,'Преподаватель QA',$1,$2) as data",[address,link])).rows[0].data;
  await set(b);assert.equal((await status()).active,true);assert.equal((await status()).affiliation,null);
  await set(c);assert.equal((await status()).application.status,'pending');
  await assert.rejects(db.query("select edu_apply_mentor('Учебный центр QA','teacher',true)"));
  await assert.rejects(apply('wrong_or_person'));
  await assert.rejects(apply('teacher@example.org','http://example.org'));
  await set(a);assert.equal(await proof(c),null);
  await assert.rejects(db.query("select edu_admin_review_mentor($1,true,'Old bypass blocked')",[c]));
  await set(c);assert.equal((await apply('Teacher@example.org','https://example.org/people')).affiliation.work_email,'teacher@example.org');
  await assert.rejects(proof(c));
  await assert.rejects(db.query('select * from edu.mentor_affiliation'));
  await set(a);const first=await proof(c);
  assert.equal(first.work_email,'teacher@example.org');
  const bulk=(await db.query("select edu_admin_mentor_requests('pending',0,$1) data",[c])).rows[0].data;
  assert.ok(!JSON.stringify(bulk).includes('example.org'));
  await assert.rejects(decision(c,null,null,first.revision));
  await set(c);await apply('revised@example.org');
  await set(a);await assert.rejects(decision(c,'official_directory','Confirmed official QA listing',first.revision));
  const second=await proof(c);assert.notEqual(second.revision,first.revision);
  assert.equal(await decision(c,'official_directory','Confirmed official QA listing',second.revision),true);
  assert.equal(await proof(c),null);
  await set(c);const own=await status();assert.equal(own.active,true);assert.equal(own.affiliation.verified,true);assert.equal(own.affiliation.verification_note,undefined);
  await db.exec('reset role');
  const verified=(await db.query('select verifier,verified_at,verification_method from edu.mentor_affiliation where uid=$1',[c])).rows[0];
  assert.equal(verified.verifier,a);assert.ok(verified.verified_at);assert.equal(verified.verification_method,'official_directory');
  const journal=(await db.query("select reason from edu.audit where target=$1",[c])).rows;
  assert.ok(journal.every(r=>!r.reason?.includes('example.org')&&!r.reason?.includes('listing')));
  console.log('Mentor affiliation: old mentors, legacy resubmit, evidence privacy, stale revision, independent approval and mandatory proof checks passed.');
 } finally {await db.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

