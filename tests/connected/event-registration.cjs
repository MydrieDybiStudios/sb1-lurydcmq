const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const {db,a,b,c,set}=await require('./setup.cjs')('release');
 const [open,deadline,started,cancelled,unlimited]=Array.from({length:5},()=>crypto.randomUUID());
 try{
  await db.exec(fs.readFileSync('supabase/release/qa_event_registration.sql','utf8'));
  await db.query(`insert into events(id,status,start_time,registration_deadline,max_participants) values
    ($1,'scheduled',now()+interval '1 day',null,1),
    ($2,'scheduled',now()+interval '1 day',now()-interval '1 hour',4),
    ($3,'scheduled',now()-interval '1 hour',null,4),
    ($4,'cancelled',now()+interval '1 day',null,4),
    ($5,'scheduled',now()+interval '1 day',null,null)`,[open,deadline,started,cancelled,unlimited]);
  const register=(event,user)=>db.query('select public.register_for_event($1,$2)',[event,user]);
  const cancel=(event,user)=>db.query('select public.cancel_registration($1,$2)',[event,user]);
  await db.exec('set role anon');
  await assert.rejects(register(open,b),{code:'42501'});
  await set(b);
  await assert.rejects(register(open,a),{code:'42501'});
  await assert.rejects(register(open,null),{code:'42501'});
  await assert.rejects(db.query('insert into public.event_registrations(event_id,user_id) values($1,$2)',[open,b]),{code:'42501'});
  await register(open,b);
  await register(open,b);
  await set(c);
  await assert.rejects(cancel(open,b),{code:'42501'});
  await cancel(open,c);
  await assert.rejects(register(open,c),{message:'event_full'});
  for(const event of [deadline,started,cancelled])await assert.rejects(register(event,c),{message:'event_registration_closed'});
  await assert.rejects(register(crypto.randomUUID(),c),{message:'event_not_found'});
  await register(unlimited,c);
  await set(b);
  await cancel(open,b);
  await cancel(open,b);
  await register(unlimited,b);
  await set(c);
  await register(open,c);
  await db.exec('reset role');
  await db.query('update auth.users set banned_until=now()+interval \'1 day\' where id=$1',[b]);
  await set(b);
  await assert.rejects(register(unlimited,b),{code:'42501'});
  await db.exec('reset role');
  const count=(await db.query('select current_participants as n from events where id=$1',[open])).rows[0].n;
  const registrations=(await db.query('select user_id from event_registrations where event_id=$1',[open])).rows;
  assert.equal(count,1);
  assert.deepEqual(registrations,[{user_id:c}]);
  assert.equal((await db.query('select current_participants as n from events where id=$1',[unlimited])).rows[0].n,2);
  console.log('Offline Afisha: denied guest/spoof/blocked/direct writes; deadline, capacity, idempotency, cancel and counter passed');
 }finally{await db.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

