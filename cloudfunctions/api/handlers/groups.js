// 团单：开团、编辑、收单开关、删除、小程序码、统计、商品汇总，以及客户看到的团单。
const {
  fail, MSG, newId, newShareToken, isAdmin, assertActive, assertManager, canManageGroup,
  displayName, text, images, toInt, page, keywordWhere, andWhere, log,
} = require('../lib/core');
const { getTiersError } = require('../lib/rules');

const ORDER_PAGE = 'pages/order-create/index';

/* ── 统计 ─────────────────────────────────────────── */

/**
 * 每团统计；已取消订单只计入 cancelledCount，其余数字都不含已取消。
 * unpaidCount＝待付款＋待确认（删除团单时提醒用）。金额单位：分。
 */
const statsOf = (orders) => {
  const s = {
    orderCount: 0, buyerCount: 0, proxyCount: 0, cancelledCount: 0,
    receivable: 0, received: 0, unreceived: 0, progress: 0,
    waitPayCount: 0, waitPayAmount: 0, pendingCount: 0, pendingAmount: 0, paidCount: 0, unpaidCount: 0,
  };
  const buyers = new Set();
  orders.forEach((o) => {
    if (o.status === 'cancelled') { s.cancelledCount += 1; return; }
    s.orderCount += 1;
    s.receivable += o.total;
    buyers.add(o.customerPhone || o._id);
    if (o.proxy) s.proxyCount += 1;
    if (o.status === 'paid') { s.paidCount += 1; s.received += o.paidAmount || 0; }
    if (o.status === 'unpaid') { s.waitPayCount += 1; s.waitPayAmount += o.total; }
    if (o.status === 'declared') { s.pendingCount += 1; s.pendingAmount += o.total; }
  });
  s.buyerCount = buyers.size;
  s.unpaidCount = s.waitPayCount + s.pendingCount;
  s.unreceived = Math.max(0, s.receivable - s.received);
  s.progress = s.receivable ? Math.min(100, Math.round((s.received * 100) / s.receivable)) : 0;
  return s;
};

/** 商品汇总（叫货用）：每件商品总件数与应收金额，不含已取消订单。 */
const productSummary = (group, orders) => {
  const map = new Map(group.products.map(p => [p.id, { productId: p.id, title: p.title, qty: 0, amount: 0 }]));
  orders.forEach((o) => {
    if (o.status === 'cancelled') return;
    o.items.forEach((it) => {
      if (!map.has(it.productId)) map.set(it.productId, { productId: it.productId, title: `${it.title}（已移除）`, qty: 0, amount: 0 });
      const row = map.get(it.productId);
      row.qty += it.qty;
      row.amount += it.amount || 0;
    });
  });
  return Array.from(map.values());
};

/* ── 资料转换 ───────────────────────────────────────── */

const productForClient = p => ({
  id: p.id,
  title: p.title,
  tiers: p.tiers,
  images: p.images || [],
  // 供应商只是开团时手填的名称；旧格式（供应商快照物件）也读得出名称
  providerName: p.providerName || (p.provider && p.provider.name) || '',
});

const baseView = g => ({
  id: g._id,
  title: g.title,
  description: g.description,
  notice: g.notice,
  departAt: g.departAt,
  closeAt: g.closeAt,
  status: g.status,
  ownerName: g.ownerName,
  ownerPhone: g.ownerPhone,
  products: g.products.map(productForClient),
  deleted: Boolean(g.deleted),
});

const managerView = g => ({
  ...baseView(g),
  ownerId: g.ownerId,
  shareToken: g.shareToken,
  qrFileId: g.qrFileId || '',
  createdAt: g.createdAt,
  updatedAt: g.updatedAt,
});

/** 团主目前的收款码（读团主本人资料，换图后所有团单立即跟着换）。 */
const ownerPayQr = async (db, ownerId) => {
  const u = ownerId ? await db.get('users', String(ownerId)) : null;
  return (u && u.payQrUrl) || '';
};

/* ── 校验 ─────────────────────────────────────────── */

const normalizeProducts = async (ctx, input, existing = []) => {
  if (!Array.isArray(input) || !input.length) fail('请至少添加一件商品');
  if (input.length > 50) fail('一个团单最多 50 件商品');
  const oldById = new Map(existing.map(p => [p.id, p]));

  const result = [];
  for (let i = 0; i < input.length; i += 1) {
    const raw = input[i] || {};
    const title = text(raw.title, { label: '商品名称', max: 30, required: true });
    const tiers = (Array.isArray(raw.tiers) ? raw.tiers : []).map(t => ({ qty: toInt(t && t.qty), total: toInt(t && t.total) }));
    const tierError = getTiersError(tiers);
    if (tierError) fail(`「${title}」：${tierError}`);
    const pics = images(raw.images, 3, `「${title}」的图片`);
    const old = typeof raw.id === 'string' ? oldById.get(raw.id) : null;

    const providerName = text(raw.providerName, { label: `「${title}」的供应商`, max: 30 });
    result.push({ id: old ? old.id : newId(), title, tiers, images: pics, providerName });
  }
  return result;
};

const normalizeFields = (data) => {
  const departAt = toInt(data.departAt);
  const closeAt = toInt(data.closeAt);
  if (!departAt || !Number.isFinite(departAt)) fail('请选择出团时间');
  if (!closeAt || !Number.isFinite(closeAt)) fail('请选择收单截止时间');
  if (departAt > closeAt) fail('出团时间不能晚于收单截止时间');
  return {
    title: text(data.title, { label: '团单名称', max: 20, required: true }),
    description: text(data.description, { label: '团单介绍', max: 200 }),
    notice: text(data.notice, { label: '给客户的说明', max: 200 }),
    departAt,
    closeAt,
  };
};

const loadManaged = async (ctx, id) => {
  const { db, user, now } = ctx;
  assertManager(user, now());
  const g = await db.get('groups', String(id || ''));
  if (!g || g.deleted) fail(MSG.notFound);
  if (!canManageGroup(user, g, now())) fail(MSG.denied);
  return g;
};

const ordersOfGroups = (db, groupIds) => (groupIds.length
  ? db.findAll('orders', { groupId: { $in: groupIds } })
  : Promise.resolve([]));

/* ── 动作 ─────────────────────────────────────────── */

const list = async (ctx, data) => {
  const { db, user, now } = ctx;
  assertManager(user, now());
  const scope = isAdmin(user) ? { deleted: false } : { ownerId: user._id, deleted: false };
  const where = andWhere(
    scope,
    data.status === 'open' || data.status === 'closed' ? { status: data.status } : null,
    keywordWhere(data.keyword, ['title']),
  );
  const first = !Number(data.skip);
  const orderScope = isAdmin(user)
    ? { groupDeleted: false }
    : { groupOwnerId: user._id, groupDeleted: false };
  // 团单分页、第一页的总览（取代旧的数据中心页）彼此不依赖，并行查询
  const [res, allOrders, openCount] = await Promise.all([
    page(db, 'groups', where, data),
    first ? db.findAll('orders', orderScope) : null,
    first ? db.count('groups', { ...scope, status: 'open' }) : 0,
  ]);
  const ids = res.list.map(g => g._id);
  const orders = allOrders
    ? allOrders.filter(o => ids.includes(o.groupId))
    : await ordersOfGroups(db, ids);
  const result = {
    hasMore: res.hasMore,
    list: res.list.map(g => ({
      ...managerView(g),
      stats: statsOf(orders.filter(o => o.groupId === g._id)),
    })),
  };
  if (first) result.summary = { ...statsOf(allOrders), openCount };
  return result;
};

const get = async (ctx, data) => {
  const g = await loadManaged(ctx, data.id);
  const [orders, payQrUrl] = await Promise.all([
    ctx.db.findAll('orders', { groupId: g._id }),
    ownerPayQr(ctx.db, g.ownerId),
  ]);
  return {
    ...managerView(g), stats: statsOf(orders), productSummary: productSummary(g, orders), payQrUrl,
  };
};

const save = async (ctx, data) => {
  const { db, user, now } = ctx;
  assertManager(user, now());
  const fields = normalizeFields(data);
  const at = now();

  if (data.id) {
    const g = await loadManaged(ctx, data.id);
    const products = await normalizeProducts(ctx, data.products, g.products);
    const patch = { ...fields, products, updatedAt: at };
    await Promise.all([
      db.update('groups', g._id, patch),
      g.title !== fields.title ? db.updateMany('orders', { groupId: g._id }, { groupTitle: fields.title }) : null,
      log(ctx, { action: '编辑团单', targetType: '团单', targetId: g._id, summary: fields.title, visibleTo: [g.ownerId] }),
    ]);
    return managerView({ ...g, ...patch });
  }

  if (fields.closeAt <= at) fail('收单截止时间必须晚于现在');
  const products = await normalizeProducts(ctx, data.products);
  const app = user.guideApplication || {};
  const doc = {
    _id: newId(),
    ownerId: user._id,
    ownerName: displayName(user),
    ownerPhone: (app.status === 'approved' && app.phone) || user.phone || '',
    ...fields,
    products,
    status: 'open',
    shareToken: newShareToken(),
    qrFileId: '',
    deleted: false,
    deletedAt: 0,
    createdAt: at,
    updatedAt: at,
  };
  await Promise.all([
    db.add('groups', doc),
    log(ctx, {
      action: data.copyFrom ? '复制开团' : '开团', targetType: '团单', targetId: doc._id, summary: fields.title,
    }),
  ]);
  return managerView(doc);
};

const setStatus = async (ctx, data) => {
  const { db, now } = ctx;
  const g = await loadManaged(ctx, data.id);
  const status = data.status === 'open' ? 'open' : 'closed';
  if (status === 'open' && g.closeAt <= now()) fail('收单截止时间已过，请先编辑团单修改截止时间');
  await Promise.all([
    db.update('groups', g._id, { status, updatedAt: now() }),
    log(ctx, {
      action: status === 'open' ? '开放收单' : '停止收单', targetType: '团单', targetId: g._id, summary: g.title, visibleTo: [g.ownerId],
    }),
  ]);
  return managerView({ ...g, status });
};

const remove = async (ctx, data) => {
  const { db, now } = ctx;
  const g = await loadManaged(ctx, data.id);
  const at = now();
  // 订单保留（客户付过钱的记录不能消失），只标记所属团单已删除。三个写入并行。
  await Promise.all([
    db.update('groups', g._id, { deleted: true, deletedAt: at, updatedAt: at }),
    db.updateMany('orders', { groupId: g._id }, { groupDeleted: true }),
    log(ctx, { action: '删除团单', targetType: '团单', targetId: g._id, summary: g.title, visibleTo: [g.ownerId] }),
  ]);
  return { id: g._id };
};

const qrcode = async (ctx, data) => {
  const { db, now } = ctx;
  const g = await loadManaged(ctx, data.id);
  if (g.qrFileId) return { fileId: g.qrFileId };
  if (!ctx.makeQr) fail('本地测试模式无法生成小程序码，请用「分享给好友」');
  const fileId = await ctx.makeQr(g.shareToken, ORDER_PAGE);
  await db.update('groups', g._id, { qrFileId: fileId, updatedAt: now() });
  return { fileId };
};

/**
 * 客户看到的团单（也就是下单页）。
 * 进得来的条件：分享凭证正确，或本人已在本团下过单，或本团团主/管理员（可代客下单）。
 */
const resolveCustomerAccess = async (ctx, data) => {
  const { db, user, now } = ctx;
  assertActive(user);
  const token = String(data.token || data.scene || '');
  const mine = groupId => db.find('orders', { groupId, buyerId: user._id }, { orderBy: ['createdAt', 'desc'], limit: 50 });
  let g = null;
  let myOrders;
  if (data.id) {
    // 有团单编号时，团单与自己的订单并行查
    [g, myOrders] = await Promise.all([db.get('groups', String(data.id)), mine(String(data.id))]);
  } else if (token) {
    g = (await db.find('groups', { shareToken: token }, { limit: 1 }))[0] || null;
  }
  if (!g) fail('链接无效或团单不存在');
  if (!myOrders) myOrders = await mine(g._id);

  const isGroupManager = canManageGroup(user, g, now());
  const tokenOk = Boolean(token) && token === g.shareToken;
  if (!isGroupManager && !tokenOk && !myOrders.length) fail('链接无效或已失效，请向团主索取新的链接');
  if (g.deleted && !myOrders.length) fail('该团单已被团主删除');
  return { g, isGroupManager, myOrders };
};

/** 客户自助下单是否开放；不开放时回传原因。 */
const closedReason = (g, now) => {
  if (g.deleted) return '该团单已被团主删除';
  if (g.status !== 'open') return '团主已停止收单';
  if (g.closeAt <= now) return '已过收单截止时间';
  return '';
};

const forCustomer = async (ctx, data) => {
  const { g, isGroupManager, myOrders } = await resolveCustomerAccess(ctx, data);
  const reason = closedReason(g, ctx.now());
  return {
    group: baseView(g),
    payQrUrl: await ownerPayQr(ctx.db, g.ownerId),
    canOrder: !reason,
    closedReason: reason,
    isGroupManager,
    // 分享凭证只回给能管理本团的人，客户端不必持有
    shareToken: isGroupManager ? g.shareToken : '',
    myOrders: myOrders.map(o => ({
      id: o._id, no: o.no, total: o.total, status: o.status, createdAt: o.createdAt, itemCount: o.items.reduce((s, it) => s + it.qty, 0),
    })),
  };
};

module.exports = {
  resolveCustomerAccess,
  closedReason,
  ownerPayQr,
  actions: {
    'groups.list': list,
    'groups.get': get,
    'groups.save': save,
    'groups.setStatus': setStatus,
    'groups.remove': remove,
    'groups.qrcode': qrcode,
    'groups.forCustomer': forCustomer,
  },
};
