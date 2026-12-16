// 供应商：团主自己维护的上游名单（不是帐号）。
const {
  fail, MSG, newId, isAdmin, assertManager, text, page, log,
} = require('../lib/core');

const toClient = p => ({
  id: p._id,
  name: p.name,
  contact: p.contact,
  note: p.note || '',
  active: p.active !== false,
  ownerId: p.ownerId,
});

const scopeWhere = (user, extra = {}) => (isAdmin(user) ? { ...extra } : { ownerId: user._id, ...extra });

const list = async (ctx, data) => {
  const { db, user, now } = ctx;
  assertManager(user, now());
  const where = scopeWhere(user, data.activeOnly ? { active: true } : {});
  const res = await page(db, 'providers', where, data, ['updatedAt', 'desc']);
  return { hasMore: res.hasMore, list: res.list.map(toClient) };
};

const loadOwned = async (ctx, id) => {
  const { db, user } = ctx;
  const p = await db.get('providers', String(id || ''));
  if (!p) fail(MSG.notFound);
  if (!isAdmin(user) && p.ownerId !== user._id) fail(MSG.denied);
  return p;
};

const get = async (ctx, data) => {
  assertManager(ctx.user, ctx.now());
  return toClient(await loadOwned(ctx, data.id));
};

const save = async (ctx, data) => {
  const { db, user, now } = ctx;
  assertManager(user, now());
  const fields = {
    name: text(data.name, { label: '供应商名称', max: 30, required: true }),
    contact: text(data.contact, { label: '联系方式', max: 50, required: true }),
    note: text(data.note, { label: '备注', max: 200 }),
    updatedAt: now(),
  };
  if (data.id) {
    const p = await loadOwned(ctx, data.id);
    await db.update('providers', p._id, fields);
    await log(ctx, { action: '编辑供应商', targetType: '供应商', targetId: p._id, summary: fields.name, visibleTo: [p.ownerId] });
    return toClient({ ...p, ...fields });
  }
  const doc = { _id: newId(), ownerId: user._id, active: true, createdAt: fields.updatedAt, ...fields };
  await db.add('providers', doc);
  await log(ctx, { action: '新增供应商', targetType: '供应商', targetId: doc._id, summary: fields.name });
  return toClient(doc);
};

const setActive = async (ctx, data) => {
  const { db, user, now } = ctx;
  assertManager(user, now());
  const p = await loadOwned(ctx, data.id);
  const active = Boolean(data.active);
  await db.update('providers', p._id, { active, updatedAt: now() });
  await log(ctx, {
    action: active ? '启用供应商' : '停用供应商', targetType: '供应商', targetId: p._id, summary: p.name, visibleTo: [p.ownerId],
  });
  return toClient({ ...p, active });
};

module.exports = {
  actions: {
    'providers.list': list,
    'providers.get': get,
    'providers.save': save,
    'providers.setActive': setActive,
  },
};
