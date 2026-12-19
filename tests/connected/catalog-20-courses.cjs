const assert=require('node:assert/strict'), fs=require('node:fs');
const sql=n=>fs.readFileSync('supabase/release/'+n+'.sql','utf8');
(async()=>{
 const {db,a,b,set}=await require('./setup.cjs')('release');
 try {
  await db.exec(`RESET ROLE;
    CREATE SEQUENCE public.courses_id_seq START 2;
    ALTER TABLE public.courses ALTER COLUMN id SET DEFAULT nextval('public.courses_id_seq'),
      ADD COLUMN key text, ADD COLUMN title text DEFAULT 'Existing course',
      ADD COLUMN description text, ADD COLUMN directions text[], ADD COLUMN difficulty text,
      ADD COLUMN lessons jsonb, ADD COLUMN test jsonb;
    INSERT INTO public.courses(key,title) SELECT 'existing-'||i,'Existing '||i FROM generate_series(2,15) i;`);
  for(const migration of ['qa_learning_profile_compatibility','qa_authoritative_learning','qa_project_defense_schedule_assessment','qa_xp_levels'])
    await db.exec(sql(migration));
  const base=(await db.query('SELECT * FROM public.courses ORDER BY id')).rows;
  assert.equal(base.length,15);
  const seed=sql('qa_course_catalog_20');
  await db.exec(seed);
  const rows=(await db.query(`SELECT c.id,c.key,c.directions, e.questions,e.answer_key,
    jsonb_array_length(c.lessons) lessons
    FROM public.courses c JOIN edu.assessment_exams e ON e.course_id=c.id
    ORDER BY c.id`)).rows;
  assert.equal(rows.length,5);
  assert.deepEqual(rows.flatMap(r=>r.directions).sort(),['ecology','ecology','geology','it','oil-gas']);
  assert.ok(rows.every(r=>r.lessons===3&&r.questions.length===5&&r.answer_key.length===5
       && r.questions.every((q,i)=>new Set(q.options).size===3&&r.answer_key[i]>=0&&r.answer_key[i]<3)));
  const full=async()=>(await db.query('SELECT * FROM public.courses ORDER BY id')).rows;
  const snapshot=await full();
  assert.equal(snapshot.length,20);assert.deepEqual(snapshot.slice(0,15),base);
  await db.exec(seed); assert.deepEqual(await full(),snapshot);
  await db.query("UPDATE public.courses SET description='Existing editor change' WHERE id=$1",[rows[0].id]);
  await assert.rejects(db.exec(seed),/Course seed conflict/);
  assert.equal((await full())[rows[0].id-1].description,'Existing editor change');

  const call=async(fn,args=[])=>(await db.query('SELECT '+fn+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') AS result',args)).rows[0].result;
  await set(a);
  for(const {id,answer_key} of rows){
   const exam=await call('public.edu_assessment_questions',[id]);
   assert.equal(exam.questions.length,5);
   assert.ok(exam.questions.every(q=>!('answer' in q)&&!('correct' in q)));
   const submit=answers=>call('public.edu_assessment_submit',[id,exam.revision,crypto.randomUUID(),answers]);
   assert.equal((await submit(answer_key.map(v=>(v+1)%3))).passed,false);
   assert.equal((await submit(answer_key)).passed,true);
   assert.equal((await submit(answer_key)).passed,true);
  }
  const xp=await call('public.edu_my_xp');
  assert.equal(xp.total_xp,200);
  assert.equal(xp.recent.filter(r=>r.source==='course').length,5);
  await set(b);assert.equal((await call('public.edu_my_xp')).total_xp,0);
  console.log('20 catalog rows; old rows unchanged; 5 courses, 15 lessons, 25 private questions; retry/collision and one XP award per passed course verified');
 } finally { await db.close(); }
})().catch(e=>{console.error(e); process.exitCode=1;});
