const assert = require('node:assert/strict');
const fs = require('node:fs');
(async()=>{
  const { db,a } = await require('./setup.cjs')(true);
  const query = sql => fs.readFileSync('supabase/release/'+sql+'.sql','utf8');
  const checks = async () => Object.fromEntries((await db.query(query('readiness'))).rows.map(row=>[row.check_name,row.status]));
  try {
    const before = await checks();
    assert.equal(before.edu_api,'blocked');
    assert.equal(before.realtime_publication,'blocked');
    assert.equal(before.private_bucket,'blocked');
    for (const table of ['profiles','projects','project_tasks','project_files','project_comments','project_members'])
      await db.exec('alter table '+table+' enable row level security');
    await db.exec('create table public.courses(id int); create publication supabase_realtime');
    assert.equal((await checks()).catalog_guest_write_without_rls,'ok');
    await db.exec('grant update(id) on public.courses to authenticated');
    assert.equal((await checks()).catalog_guest_write_without_rls,'blocked');
    await db.exec('revoke update(id) on public.courses from authenticated; grant delete on public.courses to anon');
    assert.equal((await checks()).catalog_guest_write_without_rls,'blocked');
    await require('./baseline.cjs')(db,a)
    assert.equal((await checks()).catalog_guest_write_without_rls,'ok');
    await db.exec(query('edu'));
    const installed = await checks();
    for (const [name,state] of Object.entries(installed)) assert.equal(state,'ok',name);
    await db.exec(query('rollback'));
    const rolledBack = await checks();
    for (const name of ['edu_api','moderation_db','realtime_publication','storage_rls','project_comments_publication']) assert.equal(rolledBack[name],'blocked',name);
    console.log('Metadata readiness verified before install, after install and after rollback on synthetic PGlite');
  } finally { await db.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
