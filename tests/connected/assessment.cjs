const assert=require('node:assert/strict'),fs=require('node:fs');
const load=(name)=>fs.readFileSync('supabase/release/'+name+'.sql','utf8');
(async()=>{
 const {db,a,b,set}=await require('./setup.cjs')('release');
 try{
  await db.exec("RESET ROLE; CREATE SEQUENCE public.courses_id_seq START 2; ALTER TABLE public.courses ALTER COLUMN id SET DEFAULT nextval('public.courses_id_seq'),ADD COLUMN key text,ADD COLUMN title text DEFAULT 'Старый курс',ADD COLUMN description text,ADD COLUMN directions text[],ADD COLUMN difficulty text,ADD COLUMN lessons jsonb,ADD COLUMN test jsonb;"+load('qa_learning_profile_compatibility'));
  await db.exec("INSERT INTO public.completed_courses(user_id,course_id,course_name,score,total,percentage) VALUES ('"+a+"',1,'Старый курс',1,1,100)");
  await db.exec("CREATE FUNCTION public.edu_admin_moderation_profile(subject uuid) RETURNS jsonb LANGUAGE sql AS $$ SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT cc.course_id,cc.course_name,cc.percentage,cc.completed_at FROM public.completed_courses cc WHERE cc.user_id=subject) x $$;");
  await db.exec(load('qa_authoritative_learning')+load('qa_course_geological_section'));
  const [{id}]=(await db.query("SELECT id FROM public.courses WHERE key='reading-geological-section'")).rows;
  const readonly=(await db.query("SELECT has_table_privilege('authenticated','public.completed_courses','INSERT') completed_write,has_table_privilege('authenticated','public.progress','UPDATE') progress_write,has_table_privilege('authenticated','public.user_achievements','INSERT') award_write,has_table_privilege('authenticated','edu.assessment_exams','SELECT') key_read,has_function_privilege('anon','public.edu_assessment_submit(integer,integer,uuid,integer[])','EXECUTE') anon_submit")).rows[0];
  assert.deepEqual(readonly,{completed_write:false,progress_write:false,award_write:false,key_read:false,anon_submit:false});
  await set(a); 
  const as=(name,args)=>db.query('SELECT public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') result',args).then(r=>r.rows[0].result);
  const exam=await as('edu_assessment_questions',[id]);
  assert.equal(exam.questions.length,5);
  assert.deepEqual(Object.keys(exam.questions[0]).sort(),['options','question']);
  const attempt=answers=>[id,exam.revision,crypto.randomUUID(),answers];
  const payload=attempt([1,0,0,0,0]);
  const fail=await as('edu_assessment_submit',payload);
  assert.equal(fail.passed,false);assert.equal(fail.certificate_id,null);
  assert.deepEqual(await as('edu_assessment_submit',payload),fail);
  const legacy=await as('edu_certificates',[]);
  assert.equal(legacy.length,1);assert.equal(legacy[0].certificate_id,null);
  const passed=await as('edu_assessment_submit',attempt([1,2,1,2,0]));
  assert.equal(passed.passed,true);assert.equal(passed.score,5);assert.match(passed.certificate_id,/^[0-9a-f-]{36}$/);
  const canonical=await as('edu_certificates',[id]);
  assert.equal(canonical.length,1);assert.equal(canonical[0].certificate_id,passed.certificate_id);
  const repeat=await as('edu_assessment_submit',attempt([1,2,1,2,2]));
  assert.equal(repeat.certificate_id,passed.certificate_id);
  await set(b);
  assert.deepEqual(await as('edu_certificates',[id]),[]);
  await db.exec('RESET ROLE;');
  const owned=(await db.query("SELECT (SELECT count(*)::int FROM edu.assessment_attempts) attempts,(SELECT count(*)::int FROM edu.assessment_awards) issued,(SELECT count(*)::int FROM public.user_achievements) awarded")).rows[0];
  assert.deepEqual(owned,{attempts:3,issued:1,awarded:1});
  console.log('Assessment schema+course, prior records, scoped reads/writes, practice/fail/pass, retry and single canonical issuance verified');
 }finally{await db.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

