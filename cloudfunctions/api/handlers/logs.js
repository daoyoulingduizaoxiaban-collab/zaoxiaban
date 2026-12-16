// 操作记录：只读。管理员看全部；团主看自己做的与发生在自己团单上的。
const { isAdmin, assertManager, page } = require('../lib/core');

const list = async (ctx, data) => {
  const { db, user, now } = ctx;
  assertManager(user, now());
  const where = isAdmin(user) ? {} : { visibleTo: { $contains: user._id } };
  const res = await page(db, 'logs', where, data, ['at', 'desc']);
  return {
    hasMore: res.hasMore,
    list: res.list.map(l => ({
      id: l._id,
      at: l.at,
      actorName: l.actorName,
      actorRole: l.actorRole,
      action: l.action,
      targetType: l.targetType,
      summary: l.summary,
    })),
  };
};

module.exports = { actions: { 'logs.list': list } };
