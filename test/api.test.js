// 后端业务规则测试：对应 DOC/需求規格書.md 第 12 节验收清单。
// 跑法：npm test（不需要开发者工具）。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { handle, envFrom } = require('../cloudfunctions/api/app');
const { createMemoryDb } = require('../local-server/memoryDb');

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

const setup = (envSource = { OWNER_OPENIDS: 'owner' }) => {
  const db = createMemoryDb();
  let clock = Date.UTC(2026, 11, 16, 2, 0, 0);
  const env = envFrom(envSource);
  const call = async (openId, action, data = {}) => handle({
    openId, action, data, db, env, now: () => clock,
  });
  const ok = async (openId, action, data) => {
    const res = await call(openId, action, data);
    assert.equal(res.ok, true, `${action} 应成功，实际：${res.error}`);
    return res.data;
  };
  const err = async (openId, action, data) => {
    const res = await call(openId, action, data);
    assert.equal(res.ok, false, `${action} 应失败，实际成功`);
    return res.error;
  };
  const tick = (ms) => { clock += ms; };
  const now = () => clock;
  return {
    db, call, ok, err, tick, now,
  };
};

/** 建一个已审核通过的团主。 */
const makeGuide = async (t, openId, name = '王团主') => {
  await t.ok('owner', 'auth.login');
  const me = await t.ok(openId, 'auth.login');
  await t.ok(openId, 'guide.apply', { realName: name, phone: '13800000001' });
  await t.ok('owner', 'users.review', { userId: me.id, approve: true });
  return me.id;
};

const sampleProducts = () => ([
  { title: '牦牛肉干', tiers: [{ qty: 1, total: 10000 }, { qty: 6, total: 50000 }], images: [] },
  { title: '青稞饼', tiers: [{ qty: 1, total: 1550 }], images: ['https://example.com/a.png'] },
]);

const makeGroup = async (t, guideOpenId, extra = {}) => t.ok(guideOpenId, 'groups.save', {
  title: '拉萨七日团',
  description: '高原特产',
  notice: '出团第三天统一发货',
  departAt: t.now() + DAY,
  closeAt: t.now() + 3 * DAY,
  products: sampleProducts(),
  ...extra,
});

test('T1 新用户自动成为客户', async () => {
  const t = setup();
  const u = await t.ok('c1', 'auth.login');
  assert.deepEqual(u.roles, ['customer']);
  assert.equal(u.isManager, false);
  assert.equal(u.status, 'active');
  const again = await t.ok('c1', 'auth.login');
  assert.equal(again.id, u.id);
});

test('没设 owner 白名单时，第一位登录者成为 owner，第二位不是', async () => {
  const t = setup({});
  const first = await t.ok('a', 'auth.login');
  const second = await t.ok('b', 'auth.login');
  assert.equal(first.isOwner, true);
  assert.equal(second.isOwner, false);
});

test('T2 申请团主期间客户功能不受影响；通过后角色追加', async () => {
  const t = setup();
  await t.ok('owner', 'auth.login');
  const guideId = await makeGuide(t, 'g1');
  const g = await makeGroup(t, 'g1');

  const c = await t.ok('c1', 'auth.login');
  const applied = await t.ok('c1', 'guide.apply', { realName: '李四', phone: '13900000000', note: '我带团五年' });
  assert.equal(applied.status, 'active');
  assert.equal(applied.guideApplication.status, 'pending');
  // 申请审核中照样能下单
  await t.ok('c1', 'orders.create', {
    groupId: g.id, token: g.shareToken, customerName: '李四', customerPhone: '13900000000', items: [{ productId: g.products[0].id, qty: 1 }],
  });
  assert.match(await t.err('c1', 'guide.apply', { realName: '李四', phone: '13900000000' }), /审核中/);

  const pending = await t.ok('owner', 'users.list', { tab: 'pending' });
  assert.deepEqual(pending.list.map(u => u.id), [c.id]);
  const approved = await t.ok('owner', 'users.review', { userId: c.id, approve: true });
  assert.deepEqual(approved.roles, ['customer', 'guide']);
  assert.equal(approved.isGuide, true);
  assert.ok(guideId);
});

test('团主申请被拒：必填原因，角色不变，可重新申请', async () => {
  const t = setup();
  await t.ok('owner', 'auth.login');
  const c = await t.ok('c1', 'auth.login');
  await t.ok('c1', 'guide.apply', { realName: '李四', phone: '13900000000' });
  assert.match(await t.err('owner', 'users.review', { userId: c.id, approve: false }), /拒绝原因/);
  const r = await t.ok('owner', 'users.review', { userId: c.id, approve: false, remark: '资料不全' });
  assert.deepEqual(r.roles, ['customer']);
  assert.equal(r.guideApplication.status, 'rejected');
  await t.ok('c1', 'guide.apply', { realName: '李四', phone: '13900000000' });
});

test('T3 开团校验：出团不得晚于截止、价格档规则、至少一件商品', async () => {
  const t = setup();
  await makeGuide(t, 'g1');
  assert.match(await t.err('g1', 'groups.save', {
    title: 'x', departAt: t.now() + 3 * DAY, closeAt: t.now() + DAY, products: sampleProducts(),
  }), /出团时间不能晚于/);
  assert.match(await t.err('g1', 'groups.save', {
    title: 'x', departAt: t.now() + DAY, closeAt: t.now() + 2 * DAY, products: [],
  }), /至少添加一件/);
  assert.match(await t.err('g1', 'groups.save', {
    title: 'x', departAt: t.now() + DAY, closeAt: t.now() + 2 * DAY, products: [{ title: 'a', tiers: [{ qty: 2, total: 100 }] }],
  }), /第一档/);
  assert.match(await t.err('g1', 'groups.save', {
    title: 'x', departAt: t.now() + DAY, closeAt: t.now() + 2 * DAY, products: [{ title: 'a', tiers: [{ qty: 1, total: 500 }, { qty: 3, total: 400 }] }],
  }), /由低到高/);
  assert.match(await t.err('g1', 'groups.save', {
    title: 'x', departAt: t.now() + DAY, closeAt: t.now() + 2 * DAY, products: [{ title: 'a', tiers: [{ qty: 1, total: 100 }], images: ['wxfile://tmp.png'] }],
  }), /上传未完成/);
  const g = await makeGroup(t, 'g1');
  assert.equal(g.status, 'open');
  assert.equal(g.shareToken.length, 32);
  assert.equal(g.products.length, 2);
});

test('纯客户不能开团', async () => {
  const t = setup();
  await t.ok('c1', 'auth.login');
  assert.match(await t.err('c1', 'groups.save', { title: 'x' }), /权限不足/);
});

test('T4 最优组合计价，前端送的金额无效', async () => {
  const t = setup();
  await makeGuide(t, 'g1');
  const g = await makeGroup(t, 'g1');
  await t.ok('c1', 'auth.login');
  const o = await t.ok('c1', 'orders.create', {
    groupId: g.id,
    token: g.shareToken,
    customerName: '张三',
    customerPhone: '13700000000',
    total: 1,
    items: [{ productId: g.products[0].id, qty: 7, amount: 1 }, { productId: g.products[1].id, qty: 2 }],
  });
  assert.equal(o.items[0].amount, 60000); // 6 件 500 + 1 件 100
  assert.equal(o.items[1].amount, 3100);
  assert.equal(o.total, 63100);
  assert.equal(o.status, 'unpaid');
  // 姓名手机回存，下次带入
  const me = await t.ok('c1', 'auth.login');
  assert.equal(me.contactName, '张三');
});

test('T5 分享凭证错误、停止收单、过截止都不能下单', async () => {
  const t = setup();
  await makeGuide(t, 'g1');
  const g = await makeGroup(t, 'g1');
  await t.ok('c1', 'auth.login');
  const order = {
    groupId: g.id, customerName: '张三', customerPhone: '13700000000', items: [{ productId: g.products[0].id, qty: 1 }],
  };
  assert.match(await t.err('c1', 'orders.create', { ...order, token: 'wrong' }), /链接无效/);
  assert.match(await t.err('c1', 'groups.forCustomer', { id: g.id }), /链接无效/);
  // 扫码进入用 scene=shareToken
  const view = await t.ok('c1', 'groups.forCustomer', { scene: g.shareToken });
  assert.equal(view.canOrder, true);
  assert.equal(view.shareToken, '');

  await t.ok('g1', 'groups.setStatus', { id: g.id, status: 'closed' });
  assert.match(await t.err('c1', 'orders.create', { ...order, token: g.shareToken }), /停止收单/);
  const closedView = await t.ok('c1', 'groups.forCustomer', { id: g.id, token: g.shareToken });
  assert.equal(closedView.canOrder, false);
  assert.match(closedView.closedReason, /停止收单/);

  await t.ok('g1', 'groups.setStatus', { id: g.id, status: 'open' });
  t.tick(4 * DAY);
  assert.match(await t.err('c1', 'orders.create', { ...order, token: g.shareToken }), /收单截止/);
  assert.match(await t.err('g1', 'groups.setStatus', { id: g.id, status: 'open' }), /截止时间已过/);
});

test('手机号与数量校验', async () => {
  const t = setup();
  await makeGuide(t, 'g1');
  const g = await makeGroup(t, 'g1');
  await t.ok('c1', 'auth.login');
  const base = { groupId: g.id, token: g.shareToken, customerName: '张三' };
  assert.match(await t.err('c1', 'orders.create', { ...base, customerPhone: 'abc', items: [{ productId: g.products[0].id, qty: 1 }] }), /手机号/);
  assert.match(await t.err('c1', 'orders.create', { ...base, customerPhone: '13700000000', items: [{ productId: g.products[0].id, qty: 0 }] }), /至少选择/);
  assert.match(await t.err('c1', 'orders.create', { ...base, customerPhone: '13700000000', items: [{ productId: g.products[0].id, qty: 1.5 }] }), /数量不正确/);
  assert.match(await t.err('c1', 'orders.create', { ...base, customerPhone: '13700000000', items: [{ productId: 'nope', qty: 1 }] }), /移除/);
});

test('T6/T7 付款声明、撤回、退回、确认、取消', async () => {
  const t = setup();
  await makeGuide(t, 'g1');
  const g = await makeGroup(t, 'g1');
  await t.ok('c1', 'auth.login');
  const create = () => t.ok('c1', 'orders.create', {
    groupId: g.id, token: g.shareToken, customerName: '张三', customerPhone: '13700000000', items: [{ productId: g.products[0].id, qty: 1 }],
  });
  const o = await create();

  // 无凭证也能声明；金额不能超过订单金额
  assert.match(await t.err('c1', 'orders.declare', { id: o.id, method: '微信', amount: 10001 }), /不能超过/);
  assert.match(await t.err('c1', 'orders.declare', { id: o.id, method: '比特币', amount: 100 }), /付款方式/);
  const declared = await t.ok('c1', 'orders.declare', { id: o.id, method: '微信', amount: 10000 });
  assert.equal(declared.status, 'declared');
  assert.deepEqual(declared.payment.proofs, []);

  const withdrawn = await t.ok('c1', 'orders.withdraw', { id: o.id });
  assert.equal(withdrawn.status, 'unpaid');
  await t.ok('c1', 'orders.declare', { id: o.id, method: '微信', amount: 10000 });

  // 客户不能自己确认收款
  assert.match(await t.err('c1', 'orders.confirm', { id: o.id, amount: 10000 }), /权限不足/);

  assert.match(await t.err('g1', 'orders.reject', { id: o.id }), /退回原因/);
  const rejected = await t.ok('g1', 'orders.reject', { id: o.id, remark: '没收到款' });
  assert.equal(rejected.status, 'unpaid');
  const seen = await t.ok('c1', 'orders.get', { id: o.id });
  assert.equal(seen.rejectRemark, '没收到款');
  assert.equal(seen.actions.declare, true);

  await t.ok('c1', 'orders.declare', { id: o.id, method: '支付宝', amount: 10000, proofs: ['cloud://env/proof.png'] });
  const paid = await t.ok('g1', 'orders.confirm', { id: o.id, amount: 10000 });
  assert.equal(paid.status, 'paid');
  assert.equal(paid.paidAmount, 10000);
  assert.match(await t.err('g1', 'orders.cancel', { id: o.id, remark: 'x' }), /不能取消/);
  const hist = (await t.ok('c1', 'orders.get', { id: o.id })).history.map(h => h.action);
  assert.deepEqual(hist, ['下单', '声明已付款', '撤回付款声明', '声明已付款', '退回付款声明', '声明已付款', '确认收款']);

  // 客户只能取消待付款；团主取消要原因
  const o2 = await create();
  await t.ok('c1', 'orders.declare', { id: o2.id, method: '微信', amount: 100 });
  assert.match(await t.err('c1', 'orders.cancel', { id: o2.id }), /先撤回/);
  assert.match(await t.err('g1', 'orders.cancel', { id: o2.id }), /取消原因/);
  assert.equal((await t.ok('g1', 'orders.cancel', { id: o2.id, remark: '客户不要了' })).status, 'cancelled');
  const o3 = await create();
  assert.equal((await t.ok('c1', 'orders.cancel', { id: o3.id })).status, 'cancelled');

  // 团主直接登记收款
  const o4 = await create();
  const reg = await t.ok('g1', 'orders.confirm', { id: o4.id, amount: 10000, method: '现金' });
  assert.equal(reg.payment.method, '现金');
});

test('同一客户同团多次下单是独立订单（决策 15）', async () => {
  const t = setup();
  await makeGuide(t, 'g1');
  const g = await makeGroup(t, 'g1');
  await t.ok('c1', 'auth.login');
  const body = {
    groupId: g.id, token: g.shareToken, customerName: '张三', customerPhone: '13700000000', items: [{ productId: g.products[0].id, qty: 1 }],
  };
  await t.ok('c1', 'orders.create', body);
  await t.ok('c1', 'orders.create', body);
  const mine = await t.ok('c1', 'orders.list', { scope: 'mine' });
  assert.equal(mine.list.length, 2);
  // 下过单后不带凭证也能回到团单
  const view = await t.ok('c1', 'groups.forCustomer', { id: g.id });
  assert.equal(view.myOrders.length, 2);
});

test('T8 代客下单：截止后仍可下、标记代下单、客户看不到、非本团团主被拒', async () => {
  const t = setup();
  await makeGuide(t, 'g1');
  await makeGuide(t, 'g2', '赵团主');
  const g = await makeGroup(t, 'g1');
  await t.ok('g1', 'groups.setStatus', { id: g.id, status: 'closed' });
  t.tick(5 * DAY);
  const body = {
    groupId: g.id, proxy: true, customerName: '老王', customerPhone: '13600000000', items: [{ productId: g.products[1].id, qty: 3 }],
  };
  const o = await t.ok('g1', 'orders.create', body);
  assert.equal(o.proxy, true);
  assert.equal(o.proxyByName, '王团主');
  assert.match(await t.err('g2', 'orders.create', body), /链接无效|只有本团团主/);
  assert.match(await t.err('g2', 'orders.create', { ...body, token: g.shareToken }), /只有本团团主/);

  // 团主端看得到并有标记；团主自己的「我下的单」不混入
  const manage = await t.ok('g1', 'orders.list', { scope: 'manage' });
  assert.equal(manage.list[0].proxy, true);
  assert.equal((await t.ok('g1', 'orders.list', { scope: 'mine' })).list.length, 0);
  // 用该手机号的客户登入也看不到
  await t.ok('c9', 'auth.login');
  assert.equal((await t.ok('c9', 'orders.list', { scope: 'mine' })).list.length, 0);
  assert.match(await t.err('c9', 'orders.get', { id: o.id }), /权限不足/);
  // 有操作记录
  const logs = await t.ok('g1', 'logs.list');
  assert.ok(logs.list.some(l => l.action === '代客下单' && /136\*\*\*\*0000/.test(l.summary)));
});

test('T9 团主之间资料隔离', async () => {
  const t = setup();
  await makeGuide(t, 'g1');
  await makeGuide(t, 'g2', '赵团主');
  const g = await makeGroup(t, 'g1');
  await t.ok('c1', 'auth.login');
  const o = await t.ok('c1', 'orders.create', {
    groupId: g.id, token: g.shareToken, customerName: '张三', customerPhone: '13700000000', items: [{ productId: g.products[0].id, qty: 1 }],
  });
  assert.match(await t.err('g2', 'groups.get', { id: g.id }), /权限不足/);
  assert.match(await t.err('g2', 'groups.save', { id: g.id, title: '抢', departAt: t.now() + DAY, closeAt: t.now() + 2 * DAY, products: sampleProducts() }), /权限不足/);
  assert.match(await t.err('g2', 'groups.remove', { id: g.id }), /权限不足/);
  assert.match(await t.err('g2', 'orders.get', { id: o.id }), /权限不足/);
  assert.match(await t.err('g2', 'orders.confirm', { id: o.id, amount: 1 }), /权限不足/);
  assert.equal((await t.ok('g2', 'orders.list', { scope: 'manage' })).list.length, 0);
  assert.equal((await t.ok('g2', 'groups.list')).list.length, 0);
  // 客户看不到别人的单
  await t.ok('c2', 'auth.login');
  assert.match(await t.err('c2', 'orders.get', { id: o.id }), /权限不足/);
  // 管理员看得到全部
  assert.equal((await t.ok('owner', 'orders.list', { scope: 'manage' })).list.length, 1);
});

test('T10 停用用户所有功能关闭，恢复后正常', async () => {
  const t = setup();
  await makeGuide(t, 'g1');
  const g = await makeGroup(t, 'g1');
  const c = await t.ok('c1', 'auth.login');
  assert.match(await t.err('owner', 'users.setStatus', { userId: c.id, disabled: true }), /停用原因/);
  await t.ok('owner', 'users.setStatus', { userId: c.id, disabled: true, remark: '恶意下单' });
  const me = await t.ok('c1', 'auth.login');
  assert.equal(me.status, 'disabled');
  assert.match(await t.err('c1', 'orders.list', { scope: 'mine' }), /停用/);
  assert.match(await t.err('c1', 'groups.forCustomer', { id: g.id, token: g.shareToken }), /停用/);
  await t.ok('owner', 'users.setStatus', { userId: c.id, disabled: false });
  await t.ok('c1', 'orders.list', { scope: 'mine' });
});

test('T11 团主期限到期：团主功能关，客户功能在', async () => {
  const t = setup();
  const guideId = await makeGuide(t, 'g1');
  await t.ok('owner', 'users.setGuide', { userId: guideId, enabled: true, expiresAt: t.now() + DAY });
  const g = await makeGroup(t, 'g1');
  await makeGuide(t, 'g2', '赵团主');
  const other = await makeGroup(t, 'g2');
  t.tick(2 * DAY);
  const me = await t.ok('g1', 'auth.login');
  assert.equal(me.isGuide, false);
  assert.equal(me.guideExpired, true);
  assert.match(await t.err('g1', 'groups.list'), /到期/);
  assert.match(await t.err('g1', 'groups.get', { id: g.id }), /到期/);
  await t.ok('g1', 'orders.create', {
    groupId: other.id, token: other.shareToken, customerName: '王', customerPhone: '13800000001', items: [{ productId: other.products[0].id, qty: 1 }],
  });
  assert.match(await t.err('owner', 'users.setGuide', { userId: guideId, enabled: true, expiresAt: t.now() - 1 }), /晚于现在/);
});

test('T12 owner 保护与管理员权限边界', async () => {
  const t = setup();
  const owner = await t.ok('owner', 'auth.login');
  const a = await t.ok('a1', 'auth.login');
  const a2 = await t.ok('a2', 'auth.login');
  const c = await t.ok('c1', 'auth.login');
  await t.ok('owner', 'users.setAdmin', { userId: a.id, enabled: true });
  await t.ok('owner', 'users.setAdmin', { userId: a2.id, enabled: true });
  assert.match(await t.err('a1', 'users.setStatus', { userId: owner.id, disabled: true, remark: 'x' }), /拥有者/);
  assert.match(await t.err('a1', 'users.setAdmin', { userId: c.id, enabled: true }), /只有拥有者/);
  assert.match(await t.err('a1', 'users.setStatus', { userId: a2.id, disabled: true, remark: 'x' }), /权限不足/);
  assert.match(await t.err('a1', 'users.setStatus', { userId: a.id, disabled: true, remark: 'x' }), /权限不足/);
  await t.ok('a1', 'users.setStatus', { userId: c.id, disabled: true, remark: '测试' });
  assert.match(await t.err('c1', 'users.list', {}), /停用|权限不足/);
  await t.ok('a1', 'users.setStatus', { userId: c.id, disabled: false });
  assert.match(await t.err('c1', 'users.list', {}), /权限不足/);
  const list = await t.ok('a1', 'users.list', {});
  assert.equal(list.list.find(u => u.id === owner.id).canManage, false);
  assert.equal(list.list.find(u => u.id === c.id).canManage, true);
});

test('T13 删除团单：订单保留并标记团单已删除；统计与列表排除', async () => {
  const t = setup();
  await makeGuide(t, 'g1');
  const g = await makeGroup(t, 'g1');
  await t.ok('c1', 'auth.login');
  await t.ok('c1', 'orders.create', {
    groupId: g.id, token: g.shareToken, customerName: '张三', customerPhone: '13700000000', items: [{ productId: g.products[0].id, qty: 1 }],
  });
  const detail = await t.ok('g1', 'groups.get', { id: g.id });
  assert.equal(detail.stats.unpaidCount, 1);
  await t.ok('g1', 'groups.remove', { id: g.id });
  const mine = await t.ok('c1', 'orders.list', { scope: 'mine' });
  assert.equal(mine.list.length, 1);
  assert.equal(mine.list[0].groupDeleted, true);
  const groups = await t.ok('g1', 'groups.list');
  assert.equal(groups.list.length, 0);
  assert.equal(groups.summary.orderCount, 0);
  assert.match(await t.err('g1', 'groups.get', { id: g.id }), /不存在/);
  // 客户仍能看到自己的订单详情；回团单页提示已删除，不能再下单
  const view = await t.ok('c1', 'groups.forCustomer', { id: g.id });
  assert.equal(view.canOrder, false);
  assert.match(view.closedReason, /删除/);
});

test('T14 商品汇总排除已取消订单；统计正确', async () => {
  const t = setup();
  await makeGuide(t, 'g1');
  const g = await makeGroup(t, 'g1');
  await t.ok('c1', 'auth.login');
  const mk = qty => t.ok('c1', 'orders.create', {
    groupId: g.id, token: g.shareToken, customerName: '张三', customerPhone: '13700000000', items: [{ productId: g.products[0].id, qty }, { productId: g.products[1].id, qty: 1 }],
  });
  const a = await mk(2);
  await mk(5);
  const c = await mk(10);
  await t.ok('c1', 'orders.cancel', { id: c.id });
  await t.ok('c1', 'orders.declare', { id: a.id, method: '微信', amount: a.total });
  await t.ok('g1', 'orders.confirm', { id: a.id, amount: a.total });
  const d = await t.ok('g1', 'groups.get', { id: g.id });
  assert.deepEqual(d.productSummary.map(p => [p.title, p.qty]), [['牦牛肉干', 7], ['青稞饼', 2]]);
  assert.equal(d.stats.orderCount, 2);
  assert.equal(d.stats.received, a.total);
  const list = await t.ok('g1', 'groups.list');
  assert.equal(list.summary.openCount, 1);
  assert.equal(list.list[0].stats.orderCount, 2);
});

test('编辑团单：商品 id 不变、订单金额不变、已移除商品在汇总标示', async () => {
  const t = setup();
  await makeGuide(t, 'g1');
  const g = await makeGroup(t, 'g1');
  await t.ok('c1', 'auth.login');
  const o = await t.ok('c1', 'orders.create', {
    groupId: g.id, token: g.shareToken, customerName: '张三', customerPhone: '13700000000', items: [{ productId: g.products[1].id, qty: 1 }],
  });
  const products = [{ ...g.products[0], tiers: [{ qty: 1, total: 9000 }] }];
  const edited = await t.ok('g1', 'groups.save', {
    id: g.id, title: '拉萨八日团', departAt: g.departAt, closeAt: g.closeAt, products,
  });
  assert.equal(edited.products[0].id, g.products[0].id);
  assert.equal((await t.ok('c1', 'orders.get', { id: o.id })).total, 1550);
  assert.equal((await t.ok('c1', 'orders.get', { id: o.id })).groupTitle, '拉萨八日团');
  const d = await t.ok('g1', 'groups.get', { id: g.id });
  assert.ok(d.productSummary.some(p => p.title === '青稞饼（已移除）' && p.qty === 1));
});

test('T15 分页：120 笔订单全部拿得到', async () => {
  const t = setup();
  await makeGuide(t, 'g1');
  const g = await makeGroup(t, 'g1');
  await t.ok('c1', 'auth.login');
  for (let i = 0; i < 120; i += 1) {
    t.tick(1000);
    await t.ok('c1', 'orders.create', {
      groupId: g.id, token: g.shareToken, customerName: '张三', customerPhone: '13700000000', items: [{ productId: g.products[0].id, qty: 1 }],
    });
  }
  const seen = new Set();
  let skip = 0;
  for (;;) {
    const res = await t.ok('g1', 'orders.list', { scope: 'manage', skip });
    res.list.forEach(o => seen.add(o.id));
    skip += res.list.length;
    if (!res.hasMore) break;
  }
  assert.equal(seen.size, 120);
});

test('供应商：开团时手动填名称，客户看得到；没有供应商管理功能', async () => {
  const t = setup();
  await makeGuide(t, 'g1');
  const g = await makeGroup(t, 'g1', { products: [{ title: '酥油茶', tiers: [{ qty: 1, total: 3000 }], providerName: '  拉萨特产行 ' }, { title: '青稞饼', tiers: [{ qty: 1, total: 1000 }] }] });
  assert.equal(g.products[0].providerName, '拉萨特产行');
  assert.equal(g.products[1].providerName, '');
  await t.ok('c1', 'auth.login');
  const view = await t.ok('c1', 'groups.forCustomer', { id: g.id, token: g.shareToken });
  assert.equal(view.group.products[0].providerName, '拉萨特产行');
  assert.match(await t.err('g1', 'groups.save', {
    title: 'x', departAt: t.now() + DAY, closeAt: t.now() + 2 * DAY, products: [{ title: 'a', tiers: [{ qty: 1, total: 100 }], providerName: '超'.repeat(31) }],
  }), /供应商/);
  assert.match(await t.err('g1', 'providers.list', {}), /操作不存在/);
  // 旧格式（供应商快照物件）仍显示名称
  await t.db.update('groups', g.id, { products: [{ ...g.products[0], providerName: undefined, provider: { id: 'p', name: '旧供应商', contact: 'x' } }] });
  const again = await t.ok('g1', 'groups.get', { id: g.id });
  assert.equal(again.products[0].providerName, '旧供应商');
});

test('操作记录：团主只看自己相关，客户无权', async () => {
  const t = setup();
  await makeGuide(t, 'g1');
  await makeGuide(t, 'g2', '赵团主');
  await makeGroup(t, 'g1');
  await makeGroup(t, 'g2');
  const g1Logs = await t.ok('g1', 'logs.list');
  assert.ok(g1Logs.list.every(l => l.actorName !== '赵团主'));
  assert.ok(g1Logs.list.some(l => l.action === '开团'));
  await t.ok('c1', 'auth.login');
  assert.match(await t.err('c1', 'logs.list'), /权限不足/);
  const all = await t.ok('owner', 'logs.list');
  assert.ok(all.list.some(l => l.actorName === '赵团主'));
});

test('未知动作与未登录', async () => {
  const t = setup();
  assert.match(await t.err('x', 'nope'), /不存在/);
  assert.match(await t.err('x', 'orders.list'), /重新打开/);
});

test('小程序端 utils/rules.js 与云端 lib/rules.js 逐字相同', () => {
  const root = path.join(__dirname, '..');
  const a = fs.readFileSync(path.join(root, 'cloudfunctions/api/lib/rules.js'), 'utf8');
  const b = fs.readFileSync(path.join(root, 'utils/rules.js'), 'utf8');
  assert.equal(b, a);
});

test('舊版用戶資料：登入時轉成新格式，身分與名稱保留', async () => {
  const t = setup({});
  await t.db.add('users', {
    _id: 'legacy1', openId: 'old-owner', role: 'owner', roles: ['customer', 'owner'],
    displayName: 'Ivy', name: 'Ivy', phone: '13800000000', status: 'approved',
    createdAt: new Date('2026-07-30T12:50:59.302Z'), updatedAt: new Date('2026-08-25T13:44:11.493Z'),
    roleExpiresAt: '', deletedAt: null,
  });
  const me = await t.ok('old-owner', 'auth.login');
  assert.equal(me.id, 'legacy1');
  assert.equal(me.isOwner, true);
  assert.equal(me.status, 'active');
  assert.equal(me.nickname, 'Ivy');
  assert.equal(me.createdAt, Date.parse('2026-07-30T12:50:59.302Z'));
  const saved = await t.db.get('users', 'legacy1');
  assert.equal(typeof saved.updatedAt, 'number');
  assert.equal(saved.guideApplication.status, 'none');
  assert.equal(saved.guideExpiresAt, 0);
  // 新人登入不會再被當成第一個人而升成 owner
  const other = await t.ok('newbie', 'auth.login');
  assert.equal(other.isOwner, false);
});

test('非預期錯誤：一般只回通用訊息；開發者工具才附原因', async () => {
  const boom = { find: async () => { throw new Error('boom detail'); } };
  const { handle, envFrom } = require('../cloudfunctions/api/app');
  const env = envFrom({});
  const plain = await handle({ openId: 'x', action: 'groups.list', data: {}, db: boom, env });
  assert.equal(plain.ok, false);
  assert.equal(plain.debug, undefined);
  const dev = await handle({ openId: 'x', action: 'groups.list', data: {}, db: boom, env, dev: true });
  assert.match(dev.debug, /boom detail/);
  // 效能量测：开发者工具才附伺服器端耗时
  assert.equal(plain.ms, undefined);
  assert.equal(typeof dev.ms, 'number');
});

/* ── 2026-12-17 OWNER 流程對齊：收款碼、团主备注、每团统计 ── */

const orderOf = (g, openId, phone, qty = 1, extra = {}) => ({
  groupId: g.id, token: g.shareToken, customerName: `客${openId}`, customerPhone: phone, items: [{ productId: g.products[0].id, qty }], ...extra,
});

test('收款码：团主在个人资料上传，团单详情、下单页、客户订单都看得到；不带栏位不会被清掉', async () => {
  const t = setup();
  await makeGuide(t, 'g1');
  assert.match(await t.err('g1', 'me.setPayQr', { payQrUrl: 'not-a-url' }), /收款码上传未完成/);
  await t.ok('g1', 'me.update', { nickname: '王', phone: '' });
  const me = await t.ok('g1', 'me.setPayQr', { payQrUrl: 'cloud://env/payqr/a.png' });
  assert.equal(me.payQrUrl, 'cloud://env/payqr/a.png');
  assert.equal(me.nickname, '王', '只存收款码，不动昵称');
  await t.ok('g1', 'me.update', { nickname: '王二' });
  assert.equal((await t.ok('g1', 'auth.login')).payQrUrl, 'cloud://env/payqr/a.png', '改个人资料不会清掉收款码');

  const g = await makeGroup(t, 'g1');
  assert.equal((await t.ok('g1', 'groups.get', { id: g.id })).payQrUrl, 'cloud://env/payqr/a.png');
  await t.ok('c1', 'auth.login');
  const view = await t.ok('c1', 'groups.forCustomer', { id: g.id, token: g.shareToken });
  assert.equal(view.payQrUrl, 'cloud://env/payqr/a.png');
  const o = await t.ok('c1', 'orders.create', orderOf(g, 'c1', '13900000001'));
  assert.equal((await t.ok('c1', 'orders.get', { id: o.id })).payQrUrl, 'cloud://env/payqr/a.png');

  // 团主换图，旧团单立即跟着换；移除后客户端拿到空字串
  await t.ok('g1', 'me.setPayQr', { payQrUrl: 'cloud://env/payqr/b.png' });
  assert.equal((await t.ok('c1', 'orders.get', { id: o.id })).payQrUrl, 'cloud://env/payqr/b.png');
  await t.ok('g1', 'me.setPayQr', { payQrUrl: '' });
  assert.equal((await t.ok('c1', 'groups.forCustomer', { id: g.id, token: g.shareToken })).payQrUrl, '');
});

test('团主备注：团主任何状态都可改，客户看不到也改不了，不进订单历史', async () => {
  const t = setup();
  await makeGuide(t, 'g1');
  const g = await makeGroup(t, 'g1');
  await t.ok('c1', 'auth.login');
  const o = await t.ok('c1', 'orders.create', orderOf(g, 'c1', '13900000001'));
  assert.match(await t.err('c1', 'orders.setNote', { id: o.id, ownerNote: 'x' }), /权限/);
  assert.match(await t.err('g1', 'orders.setNote', { id: o.id, ownerNote: '字'.repeat(101) }), /团主备注/);

  const saved = await t.ok('g1', 'orders.setNote', { id: o.id, ownerNote: '已收现金' });
  assert.equal(saved.ownerNote, '已收现金');
  assert.equal((await t.ok('g1', 'orders.get', { id: o.id })).ownerNote, '已收现金');
  const manageList = await t.ok('g1', 'orders.list', { scope: 'manage' });
  assert.equal(manageList.list[0].ownerNote, '已收现金');

  const mine = await t.ok('c1', 'orders.get', { id: o.id });
  assert.equal(mine.ownerNote, '');
  assert.ok(!mine.history.some(h => /备注/.test(h.action)));
  assert.equal((await t.ok('c1', 'orders.list', {})).list[0].ownerNote, '');

  await t.ok('g1', 'orders.confirm', { id: o.id, amount: 10000 });
  assert.equal((await t.ok('g1', 'orders.setNote', { id: o.id, ownerNote: '' })).ownerNote, '');
  const logs = await t.ok('g1', 'logs.list', {});
  assert.ok(logs.list.some(l => l.action === '修改团主备注'));
});

test('每团统计：人数依手机去重、各状态笔数金额、未收、进度、代下单、已取消、商品金额', async () => {
  const t = setup();
  await makeGuide(t, 'g1');
  const g = await makeGroup(t, 'g1');
  await t.ok('c1', 'auth.login');
  await t.ok('c2', 'auth.login');
  const a = await t.ok('c1', 'orders.create', orderOf(g, 'c1', '13900000001', 1)); // 100
  await t.ok('c1', 'orders.create', orderOf(g, 'c1', '13900000001', 6)); // 500，同一人
  const c = await t.ok('c2', 'orders.create', orderOf(g, 'c2', '13900000002', 1)); // 100
  const d = await t.ok('c2', 'orders.create', orderOf(g, 'c2', '13900000002', 1)); // 100 → 取消
  await t.ok('g1', 'orders.create', orderOf(g, 'g1', '13900000003', 1, { proxy: true })); // 100 代下单

  await t.ok('g1', 'orders.confirm', { id: a.id, amount: 10000 });
  await t.ok('c2', 'orders.declare', { id: c.id, method: '微信', amount: 10000 });
  await t.ok('c2', 'orders.cancel', { id: d.id });

  const s = (await t.ok('g1', 'groups.get', { id: g.id })).stats;
  assert.equal(s.orderCount, 4);
  assert.equal(s.buyerCount, 3);
  assert.equal(s.proxyCount, 1);
  assert.equal(s.cancelledCount, 1);
  assert.equal(s.receivable, 80000);
  assert.equal(s.received, 10000);
  assert.equal(s.unreceived, 70000);
  assert.equal(s.progress, 13);
  assert.equal(s.paidCount, 1);
  assert.equal(s.pendingCount, 1);
  assert.equal(s.pendingAmount, 10000);
  assert.equal(s.waitPayCount, 2);
  assert.equal(s.waitPayAmount, 60000);
  assert.equal(s.unpaidCount, 3);
  const summary = (await t.ok('g1', 'groups.get', { id: g.id })).productSummary;
  assert.deepEqual(summary.map(p => [p.qty, p.amount]), [[9, 80000], [0, 0]]);
});

test('前端錯誤回報：寫進操作記錄，管理員查得到', async () => {
  const t = setup();
  await t.ok('owner', 'auth.login');
  await t.ok('c1', 'auth.login');
  await t.ok('c1', 'diag.report', { where: 'chooseMedia:payqr', errMsg: 'fail privacy' });
  const logs = await t.ok('owner', 'logs.list', {});
  assert.ok(logs.list.some(l => l.action === '前端错误' && /privacy/.test(l.summary)));
});

test('手機號不卡格式：任何長度的數字都收，有非數字才擋（前後端同一規則）', async () => {
  const { isValidPhone } = require('../utils/rules');
  ['123', '0912639963', '85291234567', '13800000000'].forEach(p => assert.equal(isValidPhone(p), true, p));
  ['', 'abc', '0912-639', '+886912', '1'.repeat(21)].forEach(p => assert.equal(isValidPhone(p), false, p));
  const t = setup();
  await makeGuide(t, 'g1');
  const g = await makeGroup(t, 'g1');
  await t.ok('c1', 'auth.login');
  const o = await t.ok('c1', 'orders.create', {
    groupId: g.id, token: g.shareToken, customerName: '台湾客人', customerPhone: '0912639963', items: [{ productId: g.products[0].id, qty: 1 }],
  });
  assert.equal(o.customerPhone, '0912639963');
  assert.match(await t.err('c1', 'me.update', { phone: '09-12' }), /只能填数字/);
});
