const assert = require('node:assert/strict');
const fs = require('node:fs');

async function run() {
  const { a, b, c, db, set, rpc, save } = await require('./setup.cjs')('release');
  try {
    // Neither the owner nor the invited member has platform rights.
    await db.exec("update profiles set role='user' where id='"+a+"'")
    const project = crypto.randomUUID();
    const create = () => db.query("select edu_create_project($1,'Проект проверки','Описание')", [project]);
    await set(a);
    assert.equal((await db.query('select is_admin() as admin')).rows[0].admin,false)
    await save('creator');
    await create();
    await create();
    assert.equal((await db.query('select role from project_members where project_id=$1', [project])).rows[0].role, 'owner');
    await set(b);
    await save('participant');
    await assert.rejects(create());
    await set(a);
    await db.exec("reset role;update edu.people set verified='Наставник' where uid='"+b+"'");
    await set(a);
    await rpc('invite', { kind: 'project', name: 'participant', scope: project, role: 'mentor' });
    await set(b);
    const request = (await rpc('inbox')).requests[0];
    await rpc('answer', { id: request.id, action: 'accepted' });
    const path = 'project/'+project+'/'+b+'_'+crypto.randomUUID()+'.pdf';
    await db.query("insert into storage.objects values('edu-private',$1)",[path]);
    await set(a);
    const journal=(state,reason)=>db.query('select edu_project_journal($1,$2,$3) as journal',[project,state,reason]);
    await journal('submitted','');
    await assert.rejects(journal('approved','Проверка роли'));
    assert.equal((await db.query('select name from storage.objects where name=$1',[path])).rows.length,1);
    await set(c);
    await assert.rejects(journal(null,''));
    assert.equal((await db.query('select name from storage.objects where name=$1',[path])).rows.length,0);
    await set(b);
    const reviewed=(await journal('revision','Требуется проверить модель')).rows[0].journal;
    assert.equal(reviewed.defense.state,'revision');
    assert(reviewed.entries.some(entry=>entry.kind==='member'));
    await set(a);
    const alerts=await rpc('inbox');
    assert(alerts.notes.some(note=>note.link==='/projects/'+project+'?tab=defense'));
    await journal('submitted','');
    await set(b);
    assert.equal((await journal('approved','Модель проверена и подтверждена')).rows[0].journal.defense.state,'approved');
    assert.equal((await db.query('select edu_leave_project($1) as left', [project])).rows[0].left, true);
    assert.equal((await db.query('select edu_project_access($1) as access', [project])).rows[0].access, false);
    assert.equal((await db.query('select name from storage.objects where name=$1',[path])).rows.length,0);
    await set(c);
    await save('tester');
    await db.exec("reset role;update edu.requests set created=created-interval '2 days'");
    await set(a);
    await rpc('invite',{kind:'project',scope:project,name:'participant'});
    await set(b);
    await rpc('answer',{id:(await rpc('inbox')).requests.find(r=>r.status==='pending').id,action:'accepted'});
    const directory=()=>db.query('select user_id,role from edu_team_directory($1)',[project]);
    assert.equal((await directory()).rows.length,2);
    const role=desired=>db.query('select edu_team_role($1,$2,$3)',[project,b,desired]);
    await assert.rejects(role('moderator'));
    await set(a);
    await assert.rejects(role('owner'));
    await role('moderator');
    await set(b);
    const invite=()=>rpc('invite',{kind:'project',scope:project,name:'tester'});
    await invite();
    assert.equal((await db.query('select is_admin() as admin')).rows[0].admin,false);
    await set(a);
    await role('member');
    await set(b);
    await assert.rejects(invite());
    await db.query('select edu_leave_project($1)',[project]);
    console.log('Scoped delegation and revocation OK');
    await db.exec('reset role');
    await db.exec(fs.readFileSync('supabase/release/rollback_team.sql', 'utf8'));
    await db.exec(fs.readFileSync('supabase/release/rollback.sql', 'utf8'));
    assert.equal((await db.query('select id from projects where id=$1', [project])).rows.length, 1);
    assert.equal((await db.query('select role from project_members where project_id=$1', [project])).rows.length, 1);
    console.log('Atomic owner, retry, consent, exit and data-preserving rollback OK');
  } finally {
    await db.close();
  }
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
