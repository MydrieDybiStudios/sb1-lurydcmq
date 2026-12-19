const fixture=require('fs').readFileSync('tests/connected/competition-jury.cjs','utf8');
const prefix=fixture.split(' await set(owner);const legacy=')[0]
eval(prefix+`
 await db.exec("reset role;create table public.profiles(id uuid,role text);insert into public.profiles values('"+admin+"','admin');insert into edu.people values('"+outsider+"',false,false,'teacher_qa')");
 for(const file of ['qa_competition_jury','qa_contest_office'])await db.exec(fs.readFileSync('supabase/release/'+file+'.sql','utf8'));
 await set(owner);const row=await rpc('submit',p);
 const office=async(op,params={})=>(await db.query('select public.edu_contest_office($1,$2) result',[op,JSON.stringify({id:row.id,revision:row.revision,...params})])).rows[0].result;
 await set(outsider);assert.deepEqual(await office('teacher'),[]);await assert.rejects(office('info'));
 await set(admin);await office('revision',{message:'Clarify sampling approach'});
 await set(owner);assert.equal((await rpc('detail',{season_id:sid})).my_submissions[0].state,'revision');
 Object.assign(row,await rpc('submit',p));
 await set(admin);await office('teacher_set',{handle:'teacher_qa'});
 await set(outsider);assert.equal((await office('teacher')).length,1);await office('recommend',{message:'Check samples'});await assert.rejects(office('admit'));
 await set(owner);assert.equal((await office('info')).recommendation,'Check samples')
 await set(admin);await rpc('jury_appoint',{season_id:sid,handle:'jury_beta'});await rpc('assign_pending',{season_id:sid});
 const review=()=>rpc('review',{submission_id:row.id,expected_revision:row.revision,decision:'score',scores:[9],comment:'Evidence is correct'});
 await set(judgeB);await office('draft',{scores:[8],message:'Private'});assert.deepEqual((await office('info')).draft.scores,[8]);await assert.rejects(review());
 await set(owner);assert.equal((await office('info')).draft,null);await assert.rejects(review());
 await set(admin);await office('admit',{scheduled:new Date(Date.now()+600000).toISOString(),format:'Онлайн'});
 await set(judgeB);await assert.rejects(review());
 await db.exec("reset role; update edu.contest_support set defense_at=now()-interval '1 hour';update edu.contest_seasons set closes_at=now()-interval '1 minute'");
 await set(judgeB);await review();await assert.rejects(review());await set(admin);await rpc('publish',{season_id:sid});
 await set(owner);assert.equal((await rpc('detail',{season_id:sid})).results.length,1);
 console.log('PASS office: submit file, revision, teacher, draft, isolation, schedule, score, publish')
 }finally{await db.close()}
})().catch(e=>{console.error(e.message,e.where?.slice(0,220),e.position);process.exitCode=1})`)
