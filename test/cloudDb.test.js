// 云数据库转接：用假的 wx-server-sdk 记录呼叫，确认查询语法翻译正确（真云端仍需部署后实测）。
const test = require('node:test');
const assert = require('node:assert/strict');
const { createCloudDb } = require('../cloudfunctions/api/lib/cloudDb');

const fakeCloud = () => {
  const calls = [];
  const _ = {
    in: v => ({ $op: 'in', v }),
    neq: v => ({ $op: 'neq', v }),
    // 真云端对空阵列的 and/or 会报错，假的也照做
    or: (v) => { if (!v.length) throw new Error('or: empty'); return { $op: 'or', v }; },
    and: (v) => { if (!v.length) throw new Error('and: empty'); return { $op: 'and', v }; },
    set: v => ({ $op: 'set', v }),
  };
  let missing = true;
  const query = coll => ({
    where(w) { calls.push(['where', coll, w]); return this; },
    orderBy(f, d) { calls.push(['orderBy', f, d]); return this; },
    skip(n) { calls.push(['skip', n]); return this; },
    limit(n) { calls.push(['limit', n]); return this; },
    async get() { return { data: [] }; },
    async count() { return { total: 3 }; },
    async add(o) {
      if (missing) { missing = false; const e = new Error('collection not exists'); throw e; }
      calls.push(['add', coll, o]);
    },
    doc(id) { return { update: async (o) => calls.push(['update', coll, id, o]), get: async () => { throw new Error('not found'); } }; },
    async update(o) { calls.push(['updateMany', coll, o]); },
  });
  const db = {
    command: _,
    RegExp: o => ({ $op: 'regexp', ...o }),
    collection: query,
    createCollection: async name => calls.push(['createCollection', name]),
  };
  return { cloud: { database: () => db }, calls };
};

test('查询语法翻译', async () => {
  const { cloud, calls } = fakeCloud();
  const db = createCloudDb(cloud);
  await db.find('orders', {
    $and: [{ groupOwnerId: 'u1', status: { $in: ['paid'] } }, { $or: [{ customerName: { $regex: 'a.b' } }] }],
  }, { orderBy: ['createdAt', 'desc'], skip: 20, limit: 21 });
  const where = calls.find(c => c[0] === 'where')[2];
  assert.equal(where.$op, 'and');
  assert.deepEqual(where.v[0], { groupOwnerId: 'u1', status: { $op: 'in', v: ['paid'] } });
  assert.equal(where.v[1].$op, 'or');
  assert.deepEqual(where.v[1].v[0].customerName, { $op: 'regexp', regexp: 'a\\.b', options: 'i' });
  assert.ok(calls.some(c => c[0] === 'skip' && c[1] === 20));
  assert.ok(calls.some(c => c[0] === 'limit' && c[1] === 21));
});

test('阵列包含、物件整个取代、集合不存在自动建立、文件不存在回 null', async () => {
  const { cloud, calls } = fakeCloud();
  const db = createCloudDb(cloud);
  await db.count('logs', { visibleTo: { $contains: 'u1' } });
  assert.deepEqual(calls.find(c => c[0] === 'where')[2], { visibleTo: 'u1' });
  await db.update('orders', 'o1', { payment: { a: 1 }, history: [1], status: 'paid', x: null });
  const upd = calls.find(c => c[0] === 'update')[3].data;
  assert.deepEqual(upd.payment, { $op: 'set', v: { a: 1 } });
  assert.deepEqual(upd.history, [1]);
  assert.equal(upd.x, null);
  await db.add('users', { _id: 'u9' });
  assert.ok(calls.some(c => c[0] === 'createCollection' && c[1] === 'users'));
  assert.ok(calls.some(c => c[0] === 'add' && c[2].data._id === 'u9'));
  assert.equal(await db.get('users', 'nope'), null);
});

test('沒有任何篩選條件（擁有者看全部訂單）：不產生空的 and/or', async () => {
  const { cloud, calls } = fakeCloud();
  const db = createCloudDb(cloud);
  const { andWhere } = require('../cloudfunctions/api/lib/core');
  await db.find('orders', andWhere(null, null, null));
  await db.find('orders', { $and: [], $or: [] });
  calls.filter(c => c[0] === 'where').forEach(c => assert.deepEqual(c[2], {}));
});
