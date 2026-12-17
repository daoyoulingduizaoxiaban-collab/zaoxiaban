// 页面流程测试：真的执行各页 js，从客户、团主、管理员三种身分走完主线闭环。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createRuntime, flush, ROOT } = require('./harness');

const DAY = 24 * 3600 * 1000;
const pad = n => String(n).padStart(2, '0');
const ymd = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const lastNav = rt => rt.log.nav[rt.log.nav.length - 1];
const idFrom = url => /[?&]id=([^&]+)/.exec(url)[1];

/** 团主用开团页建一张团单，回传团单 id 与分享凭证。 */
const createGroupViaPage = async (rt) => {
  await rt.loginAs('dev-guide');
  const p = await rt.openPage('pages/group-edit/index');
  await flush(5);
  assert.equal(p.data.state, 'ready');
  p.setData({
    form: {
      title: '拉萨七日团', description: '', notice: '统一发货', departDate: ymd(Date.now() + DAY), departTime: '09:00', closeDate: ymd(Date.now() + 3 * DAY), closeTime: '20:00',
    },
  });
  p.setData({ 'products[0].title': '牦牛肉干', 'products[0].tiers[0].total': '100' });
  p.onAddTier({ currentTarget: { dataset: { i: 0 } } });
  p.setData({ 'products[0].tiers[1].qty': '6', 'products[0].tiers[1].total': '500' });
  await p.onSave();
  await flush(650);
  const [kind, url] = lastNav(rt);
  assert.equal(kind, 'redirectTo');
  assert.match(url, /group-detail/);
  const id = idFrom(url);
  const detail = await rt.openPage('pages/group-detail/index', { id });
  await flush(5);
  assert.equal(detail.data.pageState, 'ready');
  assert.equal(detail.data.state, 'empty');
  return { id, token: detail.data.group.shareToken, detail };
};

test('开团页：时间顺序与价格档在前端先挡', async () => {
  const rt = createRuntime();
  await rt.loginAs('dev-guide');
  const p = await rt.openPage('pages/group-edit/index');
  await flush(5);
  p.setData({
    form: {
      title: 'x', description: '', notice: '', departDate: ymd(Date.now() + 3 * DAY), departTime: '09:00', closeDate: ymd(Date.now() + DAY), closeTime: '09:00',
    },
  });
  assert.match(p.buildPayload().error, /出团时间不能晚于/);
  p.setData({ 'form.departDate': ymd(Date.now() + DAY), 'products[0].title': 'a', 'products[0].tiers[0].total': '5' });
  p.onAddTier({ currentTarget: { dataset: { i: 0 } } });
  p.setData({ 'products[0].tiers[1].qty': '3', 'products[0].tiers[1].total': '4' });
  assert.match(p.buildPayload().error, /由低到高/);
  p.setData({ 'products[0].tiers[1].total': '12.345' });
  assert.match(p.buildPayload().error, /格式不对/);
});

test('主线闭环：开团 → 客户分享下单 → 声明付款 → 团主确认 → 汇总', async () => {
  const rt = createRuntime();
  const { id, token } = await createGroupViaPage(rt);

  // 客户第一次打开：只有「我的订单／我的」，订单是空的
  const customer = await rt.loginAs('dev-customer-1');
  assert.equal(customer.isManager, false);
  const orders = await rt.openPage('pages/orders/index');
  await flush(5);
  assert.equal(orders.data.scope, 'mine');
  assert.equal(orders.data.state, 'empty');

  // 从分享卡片进入下单页（不带凭证会被挡）
  const bad = await rt.openPage('pages/order-create/index', { id });
  await flush(5);
  assert.equal(bad.data.state, 'error');
  const page = await rt.openPage('pages/order-create/index', { id, t: token });
  await flush(5);
  assert.equal(page.data.state, 'ready');
  assert.equal(page.data.canOrder, true);
  for (let i = 0; i < 7; i += 1) page.onPlus({ currentTarget: { dataset: { i: 0 } } });
  assert.equal(page.data.totalText, '¥600');
  page.setData({ form: { customerName: '张三', customerPhone: '13700000000', remark: '' } });
  await page.onSubmit();
  await flush(650);
  const [kind, url] = lastNav(rt);
  assert.equal(kind, 'redirectTo');
  const orderId = idFrom(url);

  // 订单详情：声明付款（无凭证）
  const detail = await rt.openPage('pages/order-detail/index', { id: orderId });
  await flush(5);
  assert.equal(detail.data.order.actions.declare, true);
  assert.equal(detail.data.order.actions.confirm, false);
  detail.openDeclare();
  assert.equal(detail.data.pay.amount, '600');
  await detail.onSubmitPanel();
  assert.equal(detail.data.order.status, 'declared');
  assert.equal(detail.data.order.payment.proofs.length, 0);

  // 回到订单列表：有标记要刷新，就地更新
  assert.equal(rt.app().globalData.dirty.orders, true);

  // 团主确认收款
  await rt.loginAs('dev-guide');
  const gd = await rt.openPage('pages/order-detail/index', { id: orderId });
  await flush(5);
  assert.equal(gd.data.order.actions.confirm, true);
  gd.openConfirm();
  await gd.onSubmitPanel();
  assert.equal(gd.data.order.status, 'paid');

  // 团单详情：统计与汇总
  const groupPage = await rt.openPage('pages/group-detail/index', { id });
  await flush(5);
  assert.equal(groupPage.data.group.stats.orderCount, 1);
  assert.equal(groupPage.data.group.receivedText, '¥600');
  assert.equal(groupPage.data.list.length, 1);
  groupPage.onCopySummary();
  assert.match(rt.log.clipboard.pop(), /牦牛肉干：7 件/);

  // 团单列表：总览
  const groups = await rt.openPage('pages/groups/index');
  await flush(5);
  assert.equal(groups.data.summary.openCount, 1);
  assert.equal(groups.data.list[0].orderCount, 1);
});

test('代客下单：收单停止后仍可下，标记代下单', async () => {
  const rt = createRuntime();
  const { id, detail } = await createGroupViaPage(rt);
  await detail.onToggleStatus();
  assert.equal(detail.data.group.status, 'closed');
  detail.onProxy();
  assert.match(lastNav(rt)[1], /proxy=1/);
  const p = await rt.openPage('pages/order-create/index', { id, proxy: '1' });
  await flush(5);
  assert.equal(p.data.proxy, true);
  assert.equal(p.data.canOrder, true);
  assert.equal(p.data.form.customerName, '');
  p.onPlus({ currentTarget: { dataset: { i: 0 } } });
  p.setData({ form: { customerName: '老王', customerPhone: '13600000000', remark: '' } });
  await p.onSubmit();
  await flush(650);
  const o = await rt.openPage('pages/order-detail/index', { id: idFrom(lastNav(rt)[1]) });
  await flush(5);
  assert.equal(o.data.order.proxy, true);

  // 一般客户进停止收单的团：看得到原因、不能下单
  const c = await rt.loginAs('dev-customer-1');
  assert.ok(c);
  const token = (await rt.api('dev-guide', 'groups.get', { id })).data.shareToken;
  const cp = await rt.openPage('pages/order-create/index', { id, t: token });
  await flush(5);
  assert.equal(cp.data.canOrder, false);
  assert.match(cp.data.closedReason, /停止收单/);
});

test('客户申请团主 → 管理员在用户管理页通过 → 出现团主导览', async () => {
  const rt = createRuntime();
  await rt.loginAs('dev-owner');
  const me0 = await rt.loginAs('dev-customer-2');
  assert.equal(me0.isManager, false);
  const me = await rt.openPage('pages/me/index');
  await flush(5);
  assert.equal(me.data.canApply, true);

  const apply = await rt.openPage('pages/guide-apply/index');
  apply.setData({ form: { realName: '李四', phone: '13900000000', note: '' } });
  await apply.onSubmit();
  assert.equal(apply.data.app.status, 'pending');

  await rt.loginAs('dev-owner');
  const users = await rt.openPage('pages/users/index');
  await flush(5);
  assert.equal(users.data.list.length, 1);
  await users.onApprove({ currentTarget: { dataset: { i: 0 } } });
  assert.equal(users.data.state, 'empty');

  const after = await rt.loginAs('dev-customer-2');
  assert.equal(after.isGuide, true);
  assert.deepEqual(after.roles, ['customer', 'guide']);
});

test('停用帐号：页面显示停用画面', async () => {
  const rt = createRuntime();
  const c = await rt.loginAs('dev-customer-1');
  await rt.api('dev-owner', 'auth.login');
  await rt.api('dev-owner', 'users.setStatus', { userId: c.id, disabled: true, remark: '违规' });
  await rt.loginAs('dev-customer-1');
  const orders = await rt.openPage('pages/orders/index');
  await flush(5);
  assert.equal(orders.data.state, 'disabled');
  assert.match(orders.data.stateText, /违规/);
});

test('纯客户打开团主页面看到「权限不足」', async () => {
  const rt = createRuntime();
  await rt.loginAs('dev-customer-1');
  for (const route of ['pages/groups/index', 'pages/logs/index', 'pages/users/index', 'pages/group-edit/index']) {
    const p = await rt.openPage(route);
    await flush(5);
    assert.equal(p.data.state, 'denied', route);
  }
});

test('供应商：开团时手填名称，客户下单页看得到', async () => {
  const rt = createRuntime();
  await rt.loginAs('dev-guide');
  const p = await rt.openPage('pages/group-edit/index');
  await flush(5);
  p.setData({
    form: {
      title: '供应商团', description: '', notice: '', departDate: ymd(Date.now() + DAY), departTime: '09:00', closeDate: ymd(Date.now() + 3 * DAY), closeTime: '20:00',
    },
  });
  p.setData({ 'products[0].title': '酥油茶', 'products[0].tiers[0].total': '30' });
  p.onProductInput({ currentTarget: { dataset: { i: 0, key: 'providerName' } }, detail: { value: '拉萨特产行' } });
  await p.onSave();
  await flush(650);
  const id = idFrom(lastNav(rt)[1]);
  const detail = await rt.openPage('pages/group-detail/index', { id });
  await flush(5);
  const view = await rt.openPage('pages/order-create/index', { id, t: detail.data.group.shareToken });
  await flush(5);
  assert.equal(view.data.products[0].providerName, '拉萨特产行');
});

test('我的：头像那列不能点进编辑，只留「个人资料」入口；没有供应商入口', () => {
  const wxml = fs.readFileSync(path.join(ROOT, 'pages/me/index.wxml'), 'utf8');
  assert.doesNotMatch(wxml, /编辑 ›/);
  assert.equal((wxml.match(/\/pages\/profile\/index/g) || []).length, 1);
  assert.doesNotMatch(wxml, /providers/);
});

test('收款码、团主备注、统计：团主上传收款码 → 客户下单页与订单看得到 → 团主写备注、看统计', async () => {
  const rt = createRuntime();
  const { id, token } = await createGroupViaPage(rt);

  // 团主在个人资料上传收款码（上传动作本身由开发者工具处理，这里直接放结果）
  const profile = await rt.openPage('pages/profile/index');
  await flush(5);
  assert.equal(profile.data.isManager, true);
  await profile.savePayQr('https://example.com/payqr.png', 'save');
  assert.equal(profile.data.form.payQrUrl, 'https://example.com/payqr.png');
  // 重新打开个人资料：收款码已存（不必再按保存），改昵称保存也不会清掉
  const again = await rt.openPage('pages/profile/index');
  await flush(5);
  assert.equal(again.data.form.payQrUrl, 'https://example.com/payqr.png');
  again.setData({ 'form.nickname': '王导' });
  await again.onSave();
  await flush(5);

  // 客户：下单页、订单详情都看到收款码；看不到团主备注卡片
  await rt.loginAs('dev-customer-1');
  const me = await rt.openPage('pages/profile/index');
  await flush(5);
  assert.equal(me.data.isManager, false);
  const page = await rt.openPage('pages/order-create/index', { id, t: token });
  await flush(5);
  assert.equal(page.data.payQrUrl, 'https://example.com/payqr.png');
  page.onPlus({ currentTarget: { dataset: { i: 0 } } });
  page.setData({ form: { customerName: '张三', customerPhone: '13700000000', remark: '' } });
  await page.onSubmit();
  await flush(650);
  const orderId = idFrom(lastNav(rt)[1]);
  const mine = await rt.openPage('pages/order-detail/index', { id: orderId });
  await flush(5);
  assert.equal(mine.data.order.payQrUrl, 'https://example.com/payqr.png');
  assert.equal(mine.data.order.canManage, false);

  // 团主：写备注（弹窗带入原内容），列表卡片显示备注
  await rt.loginAs('dev-guide');
  const detail = await rt.openPage('pages/order-detail/index', { id: orderId });
  await flush(5);
  rt.setModalAnswer({ confirm: true, content: '已收现金' });
  await detail.onEditNote();
  await flush(5);
  assert.equal(detail.data.order.ownerNote, '已收现金');
  await detail.onEditNote();
  assert.equal(rt.log.modals[rt.log.modals.length - 1].content, '已收现金');
  await flush(5);
  const orders = await rt.openPage('pages/orders/index');
  await flush(5);
  assert.equal(orders.data.list[0].ownerNote, '已收现金');

  // 团单详情：统计与收款码
  const g = await rt.openPage('pages/group-detail/index', { id });
  await flush(5);
  assert.equal(g.data.group.payQrUrl, 'https://example.com/payqr.png');
  assert.equal(g.data.group.stats.buyerCount, 1);
  assert.equal(g.data.group.waitPayText, '¥100');
  assert.equal(g.data.group.unreceivedText, '¥100');
  assert.equal(g.data.group.productSummary[0].amountText, '¥100');
  rt.setModalAnswer({ confirm: true, content: '' });
});

test('团单详情直接显示小程序码：本地无法生成时说明原因；已生成过就直接显示', async () => {
  const rt = createRuntime();
  const { id } = await createGroupViaPage(rt);
  const local = await rt.openPage('pages/group-detail/index', { id });
  await flush(5);
  assert.equal(local.data.qrUrl, '');
  assert.match(local.data.qrError, /本地测试模式无法生成小程序码/);
  const wxml = fs.readFileSync(path.join(ROOT, 'pages/group-detail/index.wxml'), 'utf8');
  assert.match(wxml, /客人扫码下单/);

  await rt.db.update('groups', id, { qrFileId: 'cloud://env/group-qr/x.png' });
  const cloud = await rt.openPage('pages/group-detail/index', { id });
  await flush(5);
  assert.equal(cloud.data.qrUrl, 'cloud://env/group-qr/x.png');
  assert.equal(cloud.data.qrError, '');
});

/* ── 静态检查：WXML 绑定的事件都存在、标签配对 ─────────────────── */

const pageDirs = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8')).pages;

test('每页 WXML 绑定的事件在 js 里都有对应方法', () => {
  const rt = createRuntime();
  assert.ok(rt);
  pageDirs().forEach((route) => {
    const wxml = fs.readFileSync(path.join(ROOT, `${route}.wxml`), 'utf8');
    let def;
    global.Page = (d) => { def = d; };
    delete require.cache[require.resolve(path.join(ROOT, route))];
    require(path.join(ROOT, route));
    const re = /\b(?:bind|catch):?([a-z]+)="([^"{}]+)"/g;
    let m;
    while ((m = re.exec(wxml))) {
      assert.equal(typeof def[m[2]], 'function', `${route}.wxml 的 ${m[1]} 绑定 ${m[2]} 没有对应方法`);
    }
  });
});

test('WXML 标签配对正确', () => {
  const files = pageDirs().map(r => `${r}.wxml`).concat(['components/state/index.wxml', 'components/order-card/index.wxml', 'custom-tab-bar/index.wxml']);
  const voidTags = new Set(['input', 'image', 'textarea', 'icon', 'progress', 'checkbox', 'radio', 'switch', 'slider', 'page-state', 'order-card']);
  files.forEach((f) => {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/{{[\s\S]*?}}/g, '');
    const stack = [];
    const re = /<(\/?)([a-z-]+)[^>]*?(\/?)>/g;
    let m;
    while ((m = re.exec(src))) {
      const [, close, tag, selfClose] = m;
      if (selfClose) continue;
      if (close) {
        const top = stack.pop();
        assert.equal(top, tag, `${f}：</${tag}> 对不上 <${top}>`);
      } else if (!voidTags.has(tag)) {
        stack.push(tag);
      }
    }
    assert.deepEqual(stack, [], `${f}：未关闭 ${stack.join(',')}`);
    const opens = (fs.readFileSync(path.join(ROOT, f), 'utf8').match(/{{/g) || []).length;
    const closes = (fs.readFileSync(path.join(ROOT, f), 'utf8').match(/}}/g) || []).length;
    assert.equal(opens, closes, `${f}：{{ }} 不成对`);
  });
});

test('每页都有 js / wxml / wxss / json 四个档', () => {
  pageDirs().forEach((route) => {
    ['js', 'wxml', 'wxss', 'json'].forEach((ext) => {
      assert.ok(fs.existsSync(path.join(ROOT, `${route}.${ext}`)), `${route}.${ext} 不存在`);
    });
  });
});

test('正式文案不含内部字样', () => {
  const banned = /mock|debug|test|测试|QA|seed/i;
  pageDirs().forEach((route) => {
    const wxml = fs.readFileSync(path.join(ROOT, `${route}.wxml`), 'utf8')
      .replace(/<view class="card dev"[\s\S]*?<\/view>\s*<\/view>\s*<view class="tab-space">/, '');
    const visible = wxml.replace(/<[^>]+>/g, ' ');
    assert.ok(!banned.test(visible), `${route} 画面文字含内部字样：${(visible.match(banned) || [])[0]}`);
  });
});
