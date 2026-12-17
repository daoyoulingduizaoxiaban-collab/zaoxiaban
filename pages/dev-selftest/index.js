// 开发者工具专用：在云端把主要流程实际跑一遍，结果印在主控台（[selftest] 开头）。
// 正式版进不来；建立的测试团单最后会删除（订单保留并标「团单已删除」）。
const api = require('../../utils/api');
const config = require('../../utils/config');

const DAY = 86400000;

Page({
  data: { lines: [], done: false },

  onLoad() {
    if (!config.isDevTools()) { wx.reLaunch({ url: '/pages/orders/index' }); return; }
    this.run();
  },

  log(name, ok, detail) {
    const line = `${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`;
    console.log('[selftest]', line);
    this.setData({ lines: this.data.lines.concat(line) });
    return ok;
  },

  async step(name, action, data, check) {
    const t0 = Date.now();
    const res = await api.call(action, data);
    // 记录每一步耗时（含网络与云函数），写回结果时一并存下，做效能前后对照
    this.times = (this.times || []).concat(`${name.slice(0, 3)}${Date.now() - t0}/${res.ms == null ? '-' : res.ms}`);
    if (!res.ok) { this.log(name, false, `${res.error}${res.debug ? ` | ${res.debug}` : ''}`); return null; }
    const problem = check ? check(res.data) : '';
    this.log(name, !problem, problem || '');
    return problem ? null : res.data;
  },

  async run() {
    const backend = config.getBackend();
    this.log('资料后端是云端', backend === 'cloud', backend);
    const me = await this.step('登入', 'auth.login', {}, u => (u.isManager ? '' : '不是团主或管理员，无法测开团'));
    if (!me) return this.finish();
    await this.step('首页：团单列表', 'groups.list', {});
    await this.step('订单列表（本团）', 'orders.list', { scope: 'manage' });
    await this.step('订单列表（我下的）', 'orders.list', { scope: 'mine' });
    await this.step('操作记录', 'logs.list', {});
    if (me.isAdmin) await this.step('用户管理', 'users.list', {});

    const now = Date.now();
    const payload = {
      title: `[自测] ${new Date(now).toTimeString().slice(0, 5)}`,
      departAt: now + DAY, closeAt: now + 2 * DAY,
      products: [{ title: '自测商品', tiers: [{ qty: 1, total: 10000 }, { qty: 6, total: 50000 }] }],
    };
    const g = await this.step('开团', 'groups.save', payload, d => (d && d.id && d.shareToken ? '' : '没拿到团单编号或分享凭证'));
    if (!g) return this.finish();
    await this.step('团单详情', 'groups.get', { id: g.id });
    const view = await this.step('客户看团单', 'groups.forCustomer', { id: g.id, token: g.shareToken });
    const productId = view && view.group && view.group.products && view.group.products[0] && view.group.products[0].id;
    if (view && !productId) this.log('取得商品', false, '团单里没有商品');
    const order = productId && await this.step('下单 7 件（应为 ¥600）', 'orders.create', {
      groupId: g.id, token: g.shareToken, customerName: '自测客户', customerPhone: '13900000000',
      items: [{ productId, qty: 7 }],
    }, o => (o.total === 60000 ? '' : `金额是 ${o.total / 100}`));
    if (order) {
      await this.step('声明付款', 'orders.declare', { id: order.id, method: '微信', amount: 60000, note: '自测' });
      await this.step('确认收款', 'orders.confirm', { id: order.id, amount: 60000, method: '微信' });
      await this.step('订单状态为已收款', 'orders.get', { id: order.id }, o => (o.status === 'paid' ? '' : `状态是 ${o.status}`));
      await this.step('团主备注', 'orders.setNote', { id: order.id, ownerNote: '自测备注' }, o => (o.ownerNote === '自测备注' ? '' : '备注没存起来'));
      await this.step('团单统计', 'groups.get', { id: g.id }, d => (d.stats.buyerCount === 1 && d.stats.received === 60000 && d.stats.progress === 100 ? '' : '统计数字不对'));
    }
    await this.step('小程序码', 'groups.qrcode', { id: g.id });
    // 把结果写进测试团单介绍，主控台看不到时也能从资料库读回
    const fails = this.data.lines.filter(l => l.startsWith('FAIL')).map(l => l.slice(5, 40));
    const summary = `自测结果 通过${this.data.lines.length - fails.length} 失败${fails.length}${fails.length ? `：${fails.join('；')}` : ''}`;
    // 隐私保护指引：没在小程序后台设定时，手机上选照片会直接失败（模拟器不会）
    const privacy = await new Promise((resolve) => {
      if (!wx.getPrivacySetting) { resolve('无此接口'); return; }
      wx.getPrivacySetting({
        success: r => resolve(`指引「${r.privacyContractName || '未设定'}」需授权${r.needAuthorization ? '是' : '否'}`),
        fail: e => resolve(`查询失败 ${e.errMsg}`),
      });
    });
    console.log('[selftest] 隐私', privacy);
    const timing = `${privacy} 总/后端ms ${this.times.join(' ')}`;
    console.log('[selftest]', timing);
    await this.step('写入结果', 'groups.save', {
      ...payload, id: g.id, description: summary.slice(0, 200), notice: timing.slice(0, 200),
    });
    await this.step('清除测试团单', 'groups.remove', { id: g.id });
    return this.finish();
  },

  finish() {
    const fail = this.data.lines.filter(l => l.startsWith('FAIL')).length;
    console.log('[selftest]', `DONE pass=${this.data.lines.length - fail} fail=${fail}`);
    this.setData({ done: true });
  },
});
