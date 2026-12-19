const assert=require('node:assert/strict');
const fs=require('node:fs');

(async()=>{
 const {db,a,b,c,g,set}=await require('./setup.cjs')('release');
 try {
  await db.exec(fs.readFileSync('supabase/release/qa_project_team_contributions.sql','utf8'));
  await db.query("insert into project_members(project_id,user_id,role) values($1,$2,'owner'),($1,$3,'member')",[g,a,b]);
  await db.exec('grant update on project_tasks to authenticated');
  const change=(label)=>db.query('select edu_set_team_contribution($1,$2) as label',[g,label]);
  const rows=()=>db.query('select * from edu_team_contributions($1) order by user_id',[g]);
  await set(b);
  assert.equal((await change('  Геолог  ')).rows[0].label,'Геолог');
  await assert.rejects(change('a'.repeat(61)));
  await assert.rejects(change('а\nб'));
  assert.equal((await db.query('select role from project_members where project_id=$1 and user_id=$2',[g,b])).rows[0].role,'member');
  await assert.rejects(db.query("insert into project_tasks(project_id,assigned_to,status) values($1,$2,'todo')",[g,a]));
  await set(c);
  assert.equal((await rows()).rows.length,0);
  await assert.rejects(change('Чужой проект'));
  await set(a);
  assert.equal((await rows()).rows.find(r=>r.user_id===b).label,'Геолог');
  await assert.rejects(db.query("insert into project_tasks(project_id,assigned_to,status) values($1,$2,'todo')",[g,c]));
  await db.query("insert into project_tasks(project_id,assigned_to,status,edu_assigned_by) values($1,$2,'todo',$3)",[g,b,c]);
  assert.equal((await db.query('select edu_assigned_by from project_tasks')).rows[0].edu_assigned_by,a);
  assert((await db.query('select edu_api($1,$2) as data',['inbox','{}'])).rows.length);
  await set(b);
  await db.query("update project_tasks set status='in_progress',edu_assigned_by=$1",[b]);
  assert.equal((await db.query('select edu_assigned_by from project_tasks')).rows[0].edu_assigned_by,a);
  await assert.rejects(db.query('update project_tasks set assigned_to=$1',[a]));
  assert.equal((await change('')).rows[0].label,null);
  await change('Геолог');
  await db.query('select edu_leave_project($1)',[g]);
  assert.equal((await rows()).rows.length,0);
  await db.exec('reset role');
  assert.equal((await db.query('select count(*)::int as n from edu.project_contributions')).rows[0].n,0);
  await db.query("insert into project_members(project_id,user_id,role) values($1,$2,'member')",[g,b]);
  await db.query("update auth.users set banned_until=clock_timestamp()+interval '1 day' where id=$1",[b]);
  await set(a);
  assert.equal((await rows()).rows.find(r=>r.user_id===b).assignable,false);
  await assert.rejects(db.query("insert into project_tasks(project_id,assigned_to,status) values($1,$2,'todo')",[g,b]));
  await db.query('update project_tasks set assigned_to=null');
  assert.equal((await db.query('select edu_assigned_by from project_tasks')).rows[0].edu_assigned_by,null);
  console.log('Team contributions and assignment: own scoped labels, owner-only active assignee, authoritative assigner, leave/blocked checks OK.');
 } finally { await db.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});

