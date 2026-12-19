const assert = require('node:assert/strict'), fs = require('node:fs');
const sql = n => fs.readFileSync('supabase/release/'+n+'.sql','utf8');
(async () => {
 const { db,a,b,c,g,set } = await require('./setup.cjs')('release');
 const first = crypto.randomUUID(), second = crypto.randomUUID();
 try {
  await db.exec(`RESET ROLE; CREATE SEQUENCE public.courses_id_seq START 2;
   ALTER TABLE public.courses ALTER COLUMN id SET DEFAULT nextval('public.courses_id_seq'),
   ADD COLUMN key text, ADD COLUMN title text DEFAULT 'Fixture title', ADD COLUMN description text,
   ADD COLUMN directions text[], ADD COLUMN difficulty text, ADD COLUMN lessons jsonb, ADD COLUMN test jsonb;`);
  await db.exec(sql('qa_learning_profile_compatibility'));
  await db.exec(sql('qa_authoritative_learning'));
  await db.exec(sql('qa_course_geological_section'));
  await db.exec(sql('qa_project_defense_schedule_assessment'));
  await db.query("INSERT INTO public.completed_courses(user_id,course_id,course_name,score,total,percentage) VALUES($1,1,'Legacy only',1,1,100)",[b]);
  await db.query("INSERT INTO edu.assessment_awards(user_id,course_id,course_name,holder_name,score,total) VALUES($1,1,'Authoritative backfill','Fixture',1,1)",[a]);
  await db.exec(sql('qa_xp_levels'));
  const call = async (name,args=[]) => (await db.query('SELECT '+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') AS res',args)).rows[0].res;
  const mine = () => call('public.edu_my_xp');
  const award = (...p) => call('edu.xp_contest_award',p);
  const projection = async () => {const {total_xp,level,level_xp,next_level_xp,xp_to_next} = await mine();return {total_xp,level,level_xp,next_level_xp,xp_to_next}};
  const course = (await db.query("SELECT id FROM public.courses WHERE key='reading-geological-section'")).rows[0].id;
  await set(a); assert.equal((await mine()).total_xp,40);
  await set(b); assert.equal((await mine()).total_xp,0); // Legacy rows do not count.
  await assert.rejects(award(b,first,1),{code:'42501'});
  await assert.rejects(db.query('SELECT * FROM edu.xp_ledger'),{code:'42501'});
  const exam = await call('public.edu_assessment_questions',[course]);
  const nonce=crypto.randomUUID();
  const submit=(n,answers)=>call('public.edu_assessment_submit',[course,exam.revision,n,answers]);
  assert.equal((await submit(crypto.randomUUID(),[1,0,0,0,0])).passed,false);
  assert.equal((await mine()).total_xp,0);
  assert.equal((await submit(nonce,[1,2,1,2,0])).passed,true);
  assert.equal((await submit(nonce,[1,2,1,2,0])).passed,true);
  assert.equal((await mine()).total_xp,40);
  await db.exec('RESET ROLE');
  await db.query("INSERT INTO edu.project_defense(project,state) VALUES($1,'approved')",[g]);
  await db.query("INSERT INTO edu.defense_plans(project,editor,starts,zone,format,rubric,maximum) VALUES($1,$2,now(),'UTC','remote','[]',10)",[g,b]);
  await set(a); assert.equal((await mine()).total_xp,40);
  await db.exec('RESET ROLE');
  await db.query("UPDATE edu.defense_plans SET score='[9]',earned=9,graded=now(),grader=$2 WHERE project=$1",[g,b]);
  await db.query("UPDATE edu.defense_plans SET graded=now() WHERE project=$1",[g]);
  await set(a); assert.equal((await mine()).total_xp,70);
  await db.exec('RESET ROLE');
  assert.equal(await award(a,first,1),true);
  assert.equal(await award(a,first,2),false); // Cannot replace a committed podium rank on replay.
  assert.equal(await award(b,second,3),true);
  await assert.rejects(award(c,first,4),{code:'22023'});
  await db.query("UPDATE auth.users SET banned_until=now()+interval '2 days' WHERE id=$1",[c]);
  assert.equal(await award(c,first,1),false);
  await set(c); await assert.rejects(mine(),{code:'42501'});
  await set(a);
  assert.deepEqual(await projection(),{total_xp:220,level:3,level_xp:20,next_level_xp:100,xp_to_next:80});
  assert.deepEqual((await mine()).achievements.map(x=>x.code),['contest_first']);
  assert.equal((await mine()).recent.length,3);
  await set(b);
  assert.deepEqual(await projection(),{total_xp:100,level:2,level_xp:0,next_level_xp:100,xp_to_next:100});
  assert.deepEqual((await mine()).achievements.map(x=>x.code),['contest_third']);
  await db.exec('RESET ROLE');
  await db.exec(sql('qa_xp_achievement_bonus'));
  await set(b);
  assert.equal((await mine()).total_xp,110); // Backfilled only the configured badge supported by trusted assessment.
  assert.equal((await mine()).recent.filter(x=>x.source==='achievement').length,1);
  assert.equal((await submit(crypto.randomUUID(),[1,2,1,2,0])).passed,true);
  assert.equal((await mine()).total_xp,110);
  await assert.rejects(db.query("INSERT INTO public.user_achievements(user_id,achievement_id) VALUES($1,1)",[b]),{code:'42501'});
  await set(a);
  assert.equal((await mine()).total_xp,220); // No badge for old curriculum; no second payout for the podium.
  const passedNow=await submit(crypto.randomUUID(),[1,2,1,2,0]);
  assert.equal(passedNow.passed,true);
  assert.equal((await mine()).total_xp,270);
  assert.equal((await mine()).recent.filter(x=>x.source==='achievement').length,1);
  assert.equal((await submit(crypto.randomUUID(),[1,2,1,2,0])).passed,true);
  assert.equal((await mine()).total_xp,270);
  await db.exec('RESET ROLE');
  await db.exec(sql('qa_xp_leaderboard'));
  const board=()=>call('public.edu_xp_leaderboard');
  const visible=on=>call('public.edu_set_xp_leaderboard',[on]);
  await db.query("INSERT INTO edu.people(uid,handle,discover) VALUES($1,'alpha_fixture',true),($2,'bravo_fixture',false),($3,'blocked_fixture',true)",[a,b,c]);
  await set(a);
  assert.deepEqual(await board(),{can_opt_in:true,joined:false,rows:[]});
  assert.deepEqual(await visible(true),{can_opt_in:true,joined:true,rows:[{place:1,handle:'alpha_fixture',points:90,is_me:true}]});
  assert.equal((await mine()).total_xp,270); // Ranking excludes defense and contest without changing my history.
  await assert.rejects(db.query('SELECT * FROM edu.xp_leaderboard_optins'),{code:'42501'});
  await set(b);
  assert.deepEqual(await board(),{can_opt_in:false,joined:false,rows:[{place:1,handle:'alpha_fixture',points:90,is_me:false}]});
  await assert.rejects(visible(true),{code:'22023'});
  await db.exec('RESET ROLE');
  await db.query('UPDATE edu.people SET discover=true WHERE uid=$1',[b]);
  await set(b);
  assert.deepEqual((await visible(true)).rows,[
    {place:1,handle:'alpha_fixture',points:90,is_me:false},
    {place:2,handle:'bravo_fixture',points:50,is_me:true}
  ]);
  await set(c); await assert.rejects(board(),{code:'42501'});
  await db.exec('RESET ROLE');
  await db.query('UPDATE edu.people SET discover=false WHERE uid=$1',[a]);
  await db.query('UPDATE edu.people SET discover=true WHERE uid=$1',[a]);
  await set(a);
  assert.equal((await board()).joined,false);
  assert.equal((await board()).rows[0].handle,'bravo_fixture');
  await visible(true);
  await db.exec('RESET ROLE');
  await db.query("UPDATE edu.people SET handle='alpha_changed' WHERE uid=$1",[a]);
  await set(a); assert.equal((await board()).joined,false);
  await visible(true); assert.equal((await board()).rows[0].handle,'alpha_changed');
  assert.equal((await visible(false)).joined,false);
  await db.exec('RESET ROLE; SET ROLE anon');
  await assert.rejects(board(),{code:'42501'}); await assert.rejects(visible(true),{code:'42501'});
  await assert.rejects(mine(),{code:'42501'});
  console.log('XP creation/denials, assessment replay, graded-defense transition, podium idempotency, own-only balances, levels and badges passed');
 } finally { await db.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
