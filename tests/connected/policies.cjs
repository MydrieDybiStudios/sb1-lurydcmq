const assert = require('node:assert/strict'),
  fs = require('fs');
(async () => {
  const { a, b, c, g, db, set, rpc, save } = await require('./setup.cjs')();
  await set(a);
  await assert.rejects(db.query('select * from edu.people'));
  await assert.rejects(db.query("select edu_moderation_log($1,$2,'reason','banned')", [a, b]));
  await assert.rejects(save('admin'));
  await save('qa_1');
  assert((await save('qa_2')).failure);
  assert.equal((await rpc('admin')).length, 3);
  await set(b);
  await assert.rejects(save('qa_1'));
  await save('qa_2');
  assert.equal(await rpc('available', { name: 'QA_1' }), false);
  await assert.rejects(rpc('admin'));
  await set(a);
  assert.equal((await rpc('search', { name: 'qa_' })).length, 0);
  assert.equal((await rpc('search', { name: 'QA_2' })).length, 1);
  const invite = { kind: 'project', scope: g, name: 'qa_2' };
  assert.equal(await rpc('invite', invite), true);
  assert((await rpc('invite', invite)).failure);
  const r = (await rpc('inbox')).requests[0];
  await assert.rejects(rpc('answer', { id: r.id, action: 'accepted' }));
  await set(c);
  await assert.rejects(rpc('answer', { id: r.id, action: 'accepted' }));
  await set(b);
  assert.equal((await rpc('counts')).notes, 1);
  assert.equal((await rpc('inbox')).notes[0].link,'/notifications?request='+r.id);
  await rpc('answer', { id: r.id, action: 'accepted' });
  await db.exec('reset role');
  assert.equal((await db.query('select user_id from project_members')).rows[0].user_id, b);
  console.log('privacy, handle, cooldown, consent, moderation gate OK');
  await set(a);
  for (let kind of ['direct', 'group']) {
    let scope = kind === 'group' ? await rpc('create', { kind, title: 'QA' }) : null;
    await rpc('invite', { kind, scope, name: 'qa_2' });
    await set(b);
    let req = (await rpc('inbox')).requests.find((x) => x.kind === kind);
    await rpc('answer', { id: req.id, action: 'accepted' });
    scope = (await rpc('rooms')).find((x) => x.kind === kind).id;
    const attachment = 'room/' + scope + '/' + b + '_' + crypto.randomUUID() + '.webp';
    await db.query("insert into storage.objects values('edu-private',$1)", [attachment]);
    let post = { scope, attachment, nonce: crypto.randomUUID(), body: 'QA' };
    await rpc('send', post);
    await rpc('send', post);
    await set(a);
    const incoming=(await rpc('inbox')).notes.filter(n=>n.link==='/chats?room='+scope && n.title.includes('Новое сообщение'));
    assert.equal(incoming.length,1);
    assert.equal(incoming[0].seen,false);
    await rpc('seen',{id:incoming[0].id});
    await set(a);
    assert((await rpc('inbox')).notes.find(n=>n.id===incoming[0].id).seen);
    await set(c);
    await assert.rejects(rpc('history', { scope }));
    await assert.rejects(rpc('send', post));
    assert.equal((await db.query('select * from storage.objects')).rows.length, 0);
    assert.equal((await db.query('select * from edu_updates')).rows.length, 0);
    await set(a);
    assert.equal(
      (await db.query('select * from storage.objects where name=$1', [attachment])).rows.length,
      1,
    );
    const hist = await rpc('history', { scope });
    assert.equal(hist.length, 1);
    const ref = { scope, post: hist[0].id };
    await assert.rejects(rpc('edit', { ...ref, body: 'no' }));
    await rpc('like', ref);
    await rpc('read', ref);
    console.log(kind, 'access, nonce, history, edit gate OK');
  }
  await set(a);
  await db.query('insert into project_tasks values($1,$2)', [g, b]);
  await db.query('insert into project_comments values($1,$2)', [g, a]);
  await db.query('insert into project_files values($1)', [g]);
  await assert.rejects(db.query('insert into project_members values($1,$2,$3)', [g, c, 'member']));
  await set(b);
  assert.equal((await db.query('select * from profiles')).rows.length, 1);
  assert.equal((await db.query('select * from project_comments')).rows.length, 1);
  await db.query('delete from project_members where user_id=$1', [b]);
  for (const table of ['project_comments', 'project_tasks', 'project_files'])
    assert.equal((await db.query('select * from ' + table)).rows.length, 0);
  console.log('restrictive legacy policies, task and revocation OK');
  await set(a);
  await db.query("insert into storage.objects values('edu-private',$1)", ['personal/' + a + '/avatar.webp']);
  await set(b);
  assert.equal((await db.query("select * from storage.objects where name like 'personal/%'")).rows.length, 0);
  await assert.rejects(
    db.query("insert into storage.objects values('edu-private',$1)", ['personal/' + a + '/cover.webp']),
  );
  console.log('storage privacy OK');
  await set(a);
  const group = (await rpc('rooms')).find((x) => x.kind === 'group');
  const groupRef = { scope: group.id, name: 'qa_2' };
  assert.equal((await rpc('members', groupRef)).length, 2);
  await rpc('pin_post', { ...groupRef, post: (await rpc('history', groupRef))[0].id });
  await rpc('promote', groupRef);
  await rpc('exclude', groupRef);
  await set(b);
  await assert.rejects(rpc('history', groupRef));
  console.log('moderation, removal from group OK');
  await set(b);
  await db.exec(
    "reset role;update edu.people set verified='Наставник' where uid='" + b + "';truncate edu.limits",
  );
  await set(a);
  for (const [i, action] of ['declined', 'revoked', 'expired', 'accepted'].entries()) {
    await db.exec("reset role;update edu.requests set created=now()-interval '2 days' where kind='mentor'");
    await set(a);
    assert.equal(await rpc('invite', { kind: 'mentor', name: 'qa_2' }), true);
    const req = (await rpc('inbox')).requests.find((x) => x.kind === 'mentor' && x.status === 'pending');
    if (action === 'expired') {
      await db.exec("reset role;update edu.requests set expires=now()-interval '1 day' where kind='mentor'");
      await set(b);
      await assert.rejects(rpc('answer', { id: req.id, action: 'accepted' }));
    } else {
      if (action !== 'revoked') await set(b);
      await rpc('answer', { id: req.id, action });
    }
    assert.equal((await rpc('inbox')).requests.find((x) => x.id === req.id).status, action);
  }
  const mentor = (await rpc('rooms')).find((x) => x.kind === 'mentor');
  assert(mentor);
  await rpc('seen', { id: 'all' });
  assert.equal((await rpc('counts')).notes, 0);
  await rpc('mute', { scope: mentor.id });
  await rpc('pin', { scope: mentor.id });
  await set(a);
  const send = (body, post) => rpc('send', { scope: mentor.id, body, post, nonce: crypto.randomUUID() });
  await send('test');
  const row = (await rpc('history', { scope: mentor.id }))[0];
  await rpc('edit', { scope: mentor.id, post: row.id, body: 'changed' });
  await set(b);
  assert.equal((await rpc('history', { scope: mentor.id }))[0].body, 'changed');
  await rpc('review', { scope: mentor.id, post: row.id, action: 'revision' });
  assert.equal((await rpc('history', { scope: mentor.id }))[0].review, 'revision');
  await rpc('flag', { scope: mentor.id, post: row.id });
  await rpc('block', { scope: mentor.id, post: row.id });
  await set(a);
  await assert.rejects(send('blocked'));
  await rpc('remove', { scope: mentor.id, post: row.id });
  await db.exec("reset role;update auth.users set banned_until=now()+interval '1 day' where id='" + b + "'");
  await set(b);
  await assert.rejects(rpc('inbox'));
  console.log('mentor, all statuses, notification reset, edit, moderation and blocked user OK');
  await db.close();
})().catch((e) => {
  console.error(e.message, e.position, e.where, e.internalQuery?.slice(0, 160));
  process.exit(1);
});
