// 操作记录：只读。管理员看全部；团主看自己做的与发生在自己团单上的。
const {
  isAdmin, assertManager, page, text, log,
} = require('../lib/core');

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

/** 前端错误回报（例如手机选图失败）：记成操作记录，管理员查得到，方便查手机上才有的问题。 */
const report = async (ctx, data) => {
  const where = text(data.where, { label: '位置', max: 40 }) || '未知';
  const errMsg = text(String(data.errMsg || '').slice(0, 150), { label: '错误', max: 150 });
  await log(ctx, {
    action: '前端错误', targetType: '小程序', targetId: where, summary: `${where}｜${errMsg}`,
  });
  return { ok: true };
};

module.exports = { actions: { 'logs.list': list, 'diag.report': report } };
