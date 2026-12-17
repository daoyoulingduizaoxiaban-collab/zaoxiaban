// 客户订单：下单、代客下单、付款声明、确认收款、退回、取消。
const {
  fail, MSG, newId, isAdmin, isManager, assertActive, canManageGroup, displayName, roleLabel,
  text, images, toInt, page, keywordWhere, andWhere, log,
} = require('../lib/core');
const { isValidPhone, bestPrice, MAX_QTY_PER_ITEM } = require('../lib/rules');
const { resolveCustomerAccess, closedReason, ownerPayQr } = require('./groups');

const STATUS_TEXT = {
  unpaid: '待付款', declared: '待确认', paid: '已收款', cancelled: '已取消',
};
const METHODS = ['微信', '支付宝', '现金', '其他'];

const orderNo = (at) => {
  const d = new Date(at + 8 * 3600 * 1000); // 以北京时间编号
  const ymd = d.toISOString().slice(2, 10).replace(/-/g, '');
  return `${ymd}${String(Math.floor(Math.random() * 1e4)).padStart(4, '0')}`;
};

/**
 * 依观看者身分回传订单；付款凭证只给下单本人、本团团主与管理员（能读到订单的就是这三种人）。
 * 团主备注只给能管理本团的人。
 */
const toClient = (o, viewer, canManage = false) => ({
  id: o._id,
  no: o.no,
  groupId: o.groupId,
  groupTitle: o.groupTitle,
  groupDeleted: Boolean(o.groupDeleted),
  customerName: o.customerName,
  customerPhone: o.customerPhone,
  remark: o.remark,
  items: o.items,
  total: o.total,
  status: o.status,
  statusText: STATUS_TEXT[o.status],
  payment: o.payment,
  paidAmount: o.paidAmount || 0,
  rejectRemark: o.rejectRemark || '',
  cancelRemark: o.cancelRemark || '',
  proxy: Boolean(o.proxy),
  proxyByName: o.proxyByName || '',
  ownerNote: canManage ? (o.ownerNote || '') : '',
  history: o.history || [],
  createdAt: o.createdAt,
  updatedAt: o.updatedAt,
  isBuyer: Boolean(o.buyerId) && o.buyerId === viewer._id,
});

const historyEntry = (ctx, action, extra = {}) => ({
  at: ctx.now(),
  by: displayName(ctx.user),
  role: roleLabel(ctx.user, ctx.now()),
  action,
  ...extra,
});

/* ── 下单 ─────────────────────────────────────────── */

const buildItems = (group, input) => {
  if (!Array.isArray(input) || !input.length) fail('请至少选择一件商品');
  const merged = new Map();
  input.forEach((it) => {
    const qty = toInt(it && it.qty);
    if (!qty) return;
    if (!Number.isInteger(qty) || qty < 0 || qty > MAX_QTY_PER_ITEM) fail('商品数量不正确');
    const id = String(it.productId || '');
    merged.set(id, (merged.get(id) || 0) + qty);
  });
  if (!merged.size) fail('请至少选择一件商品');
  const items = [];
  merged.forEach((qty, productId) => {
    const p = group.products.find(x => x.id === productId);
    if (!p) fail('商品已被团主移除，请重新整理页面');
    const amount = bestPrice(p.tiers, qty);
    if (amount == null) fail(`「${p.title}」无法计价`);
    items.push({ productId, title: p.title, qty, amount });
  });
  return items;
};

const create = async (ctx, data) => {
  const { db, user, now } = ctx;
  const { g, isGroupManager } = await resolveCustomerAccess(ctx, { id: data.groupId, token: data.token });
  const proxy = Boolean(data.proxy);
  if (proxy && !isGroupManager) fail('只有本团团主可以代客下单');
  if (g.deleted) fail('该团单已被团主删除');
  if (!proxy) {
    const reason = closedReason(g, now());
    if (reason) fail(reason);
  }

  const customerName = text(data.customerName, { label: '姓名', max: 20, required: true });
  const customerPhone = text(data.customerPhone, { label: '手机号', max: 20, required: true });
  if (!isValidPhone(customerPhone)) fail('手机号只能填数字');
  const remark = text(data.remark, { label: '备注', max: 100 });
  const items = buildItems(g, data.items);
  const total = items.reduce((s, it) => s + it.amount, 0);

  const at = now();
  const order = {
    _id: newId(),
    no: orderNo(at),
    groupId: g._id,
    groupOwnerId: g.ownerId,
    groupTitle: g.title,
    groupDeleted: false,
    // 代下单不绑任何客户帐号：buyerId 留空，只有团主端看得到（决策 14）。
    buyerId: proxy ? '' : user._id,
    proxy,
    proxyById: proxy ? user._id : '',
    proxyByName: proxy ? displayName(user) : '',
    customerName,
    customerPhone,
    remark,
    items,
    total,
    status: 'unpaid',
    payment: null,
    paidAmount: 0,
    rejectRemark: '',
    cancelRemark: '',
    history: [historyEntry(ctx, proxy ? '团主代客下单' : '下单', { amount: total })],
    createdAt: at,
    updatedAt: at,
  };
  await db.add('orders', order);
  // 回存联络资料与写操作记录并行
  await Promise.all([
    proxy ? null : db.update('users', user._id, { contactName: customerName, contactPhone: customerPhone, updatedAt: at }),
    log(ctx, {
    action: proxy ? '代客下单' : '下单',
    targetType: '订单',
    targetId: order._id,
      summary: `${g.title}｜${proxy ? `代 ${customerName}（${customerPhone.slice(0, 3)}****${customerPhone.slice(-4)}）` : customerName}｜¥${total / 100}`,
      visibleTo: [g.ownerId],
    }),
  ]);
  return toClient(order, user, isGroupManager);
};

/* ── 查询 ─────────────────────────────────────────── */

const list = async (ctx, data) => {
  const { db, user, now } = ctx;
  assertActive(user);
  let scope;
  if (data.scope === 'manage') {
    if (!isManager(user, now())) fail(MSG.denied);
    scope = isAdmin(user) ? {} : { groupOwnerId: user._id };
    if (data.groupId) scope = { ...scope, groupId: String(data.groupId) };
  } else {
    scope = { buyerId: user._id };
  }
  const where = andWhere(
    Object.keys(scope).length ? scope : null,
    STATUS_TEXT[data.status] ? { status: data.status } : null,
    keywordWhere(data.keyword, ['customerName', 'customerPhone', 'groupTitle', 'no']),
  );
  const res = await page(db, 'orders', Object.keys(where).length ? where : {}, data);
  const manages = o => canManageGroup(user, { ownerId: o.groupOwnerId }, now());
  return { hasMore: res.hasMore, list: res.list.map(o => toClient(o, user, manages(o))) };
};

/** 读一笔订单并判定观看者能做什么。 */
const loadOrder = async (ctx, id) => {
  const { db, user, now } = ctx;
  assertActive(user);
  const o = await db.get('orders', String(id || ''));
  if (!o) fail(MSG.notFound);
  const isBuyer = Boolean(o.buyerId) && o.buyerId === user._id;
  const canManage = canManageGroup(user, { ownerId: o.groupOwnerId }, now());
  if (!isBuyer && !canManage) fail(MSG.denied);
  return { o, isBuyer, canManage };
};

const get = async (ctx, data) => {
  const { o, isBuyer, canManage } = await loadOrder(ctx, data.id);
  const s = o.status;
  return {
    ...toClient(o, ctx.user, canManage),
    // 客户看自己的订单时附上团主收款码，方便直接扫码转账
    payQrUrl: isBuyer ? await ownerPayQr(ctx.db, o.groupOwnerId) : '',
    actions: {
      declare: isBuyer && s === 'unpaid',
      withdraw: isBuyer && s === 'declared',
      cancelSelf: isBuyer && s === 'unpaid' && !canManage,
      confirm: canManage && (s === 'unpaid' || s === 'declared'),
      reject: canManage && s === 'declared',
      cancel: canManage && (s === 'unpaid' || s === 'declared'),
    },
    canManage,
  };
};

/* ── 状态变更 ───────────────────────────────────────── */

const amountOf = (value, max, label) => {
  const v = toInt(value);
  if (!Number.isInteger(v) || v <= 0) fail(`请填写有效的${label}`);
  if (v > max) fail(`${label}不能超过订单金额`);
  return v;
};

const commit = async (ctx, o, patch, entry, logAction) => {
  const at = ctx.now();
  const next = { ...patch, history: [...(o.history || []), entry], updatedAt: at };
  // 写订单与写操作记录互不依赖，并行省一次资料库往返
  await Promise.all([
    ctx.db.update('orders', o._id, next),
    log(ctx, {
      action: logAction,
      targetType: '订单',
      targetId: o._id,
      summary: `${o.groupTitle}｜${o.customerName}｜¥${o.total / 100}`,
      visibleTo: [o.groupOwnerId],
    }),
  ]);
  const canManage = canManageGroup(ctx.user, { ownerId: o.groupOwnerId }, at);
  return toClient({ ...o, ...next }, ctx.user, canManage);
};

const declare = async (ctx, data) => {
  const { o, isBuyer } = await loadOrder(ctx, data.id);
  if (!isBuyer) fail(MSG.denied);
  if (o.status !== 'unpaid') fail('这笔订单目前不能声明付款');
  const method = METHODS.includes(data.method) ? data.method : fail('请选择付款方式');
  const amount = amountOf(data.amount, o.total, '付款金额');
  const note = text(data.note, { label: '付款备注', max: 100 });
  const proofs = images(data.proofs, 3, '付款凭证');
  const payment = {
    method, amount, note, proofs, at: ctx.now(),
  };
  return commit(ctx, o, { status: 'declared', payment, rejectRemark: '' }, historyEntry(ctx, '声明已付款', { amount, note }), '声明付款');
};

const withdraw = async (ctx, data) => {
  const { o, isBuyer } = await loadOrder(ctx, data.id);
  if (!isBuyer) fail(MSG.denied);
  if (o.status !== 'declared') fail('这笔订单目前不能撤回');
  return commit(ctx, o, { status: 'unpaid', payment: null }, historyEntry(ctx, '撤回付款声明'), '撤回付款声明');
};

const confirm = async (ctx, data) => {
  const { o, canManage } = await loadOrder(ctx, data.id);
  if (!canManage) fail(MSG.denied);
  if (o.status !== 'unpaid' && o.status !== 'declared') fail('这笔订单目前不能确认收款');
  const amount = amountOf(data.amount, o.total, '实收金额');
  const note = text(data.note, { label: '备注', max: 100 });
  const patch = { status: 'paid', paidAmount: amount, rejectRemark: '' };
  if (o.status === 'unpaid') {
    // 团主直接登记收款（客户线下付了但没在小程序声明）
    const method = METHODS.includes(data.method) ? data.method : '其他';
    patch.payment = {
      method, amount, note, proofs: [], at: ctx.now(),
    };
  }
  return commit(ctx, o, patch, historyEntry(ctx, o.status === 'unpaid' ? '登记收款' : '确认收款', { amount, note }), '确认收款');
};

const reject = async (ctx, data) => {
  const { o, canManage } = await loadOrder(ctx, data.id);
  if (!canManage) fail(MSG.denied);
  if (o.status !== 'declared') fail('这笔订单目前不能退回');
  const remark = text(data.remark, { label: '退回原因', max: 100, required: true });
  return commit(ctx, o, { status: 'unpaid', payment: null, rejectRemark: remark }, historyEntry(ctx, '退回付款声明', { note: remark }), '退回付款声明');
};

const cancel = async (ctx, data) => {
  const { o, isBuyer, canManage } = await loadOrder(ctx, data.id);
  let remark;
  if (canManage) {
    if (o.status !== 'unpaid' && o.status !== 'declared') fail('这笔订单目前不能取消');
    remark = text(data.remark, { label: '取消原因', max: 100, required: true });
  } else if (isBuyer) {
    if (o.status !== 'unpaid') fail('已声明付款的订单请先撤回，或联系团主取消');
    remark = text(data.remark, { label: '取消原因', max: 100 });
  } else {
    fail(MSG.denied);
  }
  return commit(ctx, o, { status: 'cancelled', cancelRemark: remark }, historyEntry(ctx, '取消订单', { note: remark }), '取消订单');
};

/** 团主备注：本团团主与管理员任何状态都可改，客户看不到；只记操作记录，不进订单历史（客户看得到历史）。 */
const setNote = async (ctx, data) => {
  const { o, canManage } = await loadOrder(ctx, data.id);
  if (!canManage) fail(MSG.denied);
  const ownerNote = text(data.ownerNote, { label: '团主备注', max: 100 });
  const at = ctx.now();
  await Promise.all([
    ctx.db.update('orders', o._id, { ownerNote, updatedAt: at }),
    log(ctx, {
      action: '修改团主备注',
      targetType: '订单',
      targetId: o._id,
      summary: `${o.groupTitle}｜${o.customerName}｜${ownerNote || '（清空）'}`,
      visibleTo: [o.groupOwnerId],
    }),
  ]);
  return toClient({ ...o, ownerNote, updatedAt: at }, ctx.user, true);
};

module.exports = {
  STATUS_TEXT,
  actions: {
    'orders.create': create,
    'orders.list': list,
    'orders.get': get,
    'orders.declare': declare,
    'orders.withdraw': withdraw,
    'orders.confirm': confirm,
    'orders.reject': reject,
    'orders.cancel': cancel,
    'orders.setNote': setNote,
  },
};
