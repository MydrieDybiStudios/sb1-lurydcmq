const assert = require('node:assert/strict');
const fs = require('node:fs');

async function run() {
  const { a, b, c, db, set } = await require('./setup.cjs')();
  try {
    await db.exec(fs.readFileSync('supabase/drafts/reviews.sql', 'utf8'));
    const review = async (op, args = {}) =>
      (await db.query('select edu_reviews($1,$2) as result', [op, JSON.stringify(args)])).rows[0].result;
    await set(b);
    await review('post', { body: 'Проверочный текст отзыва' });
    const [row] = await review('list');
    assert.equal(row.mine, true);
    assert(!Object.hasOwn(row, 'author'));
    await assert.rejects(review('flag', { id: row.id }));
    await set(c);
    await review('flag', { id: row.id });
    await review('flag', { id: row.id });
    await assert.rejects(review('queue'));
    await assert.rejects(review('hide', { id: row.id, reason: 'Причина теста' }));
    await set(a);
    assert.equal((await review('queue')).length, 1);
    await review('hide', { id: row.id, reason: 'Причина теста' });
    assert.deepEqual(await review('list'), []);
    await db.exec('reset role');
    const [entry] = (await db.query('select reason,actor from edu.review_audit')).rows;
    assert.equal(entry.reason, 'Причина теста');
    assert.equal(entry.actor, a);
    console.log('Review, privacy, report, moderator gate and audit OK');
  } finally {
    await db.close();
  }
}
run().catch((error) => { console.error(error); process.exitCode = 1; });

