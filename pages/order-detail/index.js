// 订单详情：全站唯一的订单完整呈现；按钮依后端回传的 actions 显示。
const api = require('../../utils/api');
const ui = require('../../utils/ui');
const { boot } = require('../../utils/page');
const { yuanToFen, fenToYuan } = require('../../utils/rules');
const { dateTime, money, ORDER_STATUS } = require('../../utils/format');

const METHODS = ['微信', '支付宝', '现金', '其他'];

const view = o => ({
  ...o,
  totalText: money(o.total),
  paidText: money(o.paidAmount),
  statusText: ORDER_STATUS[o.status].text,
  tone: ORDER_STATUS[o.status].tone,
  timeText: dateTime(o.createdAt),
  items: o.items.map(it => ({ ...it, amountText: money(it.amount) })),
  payment: o.payment ? { ...o.payment, amountText: money(o.payment.amount), timeText: dateTime(o.payment.at) } : null,
  history: o.history.slice().reverse().map(h => ({
    ...h, timeText: dateTime(h.at), amountText: h.amount ? money(h.amount) : '',
  })),
});

Page({
  data: {
    state: 'loading',
    stateText: '',
    order: null,
    panel: '', // '' | 'declare' | 'confirm'
    methods: METHODS,
    pay: {
      method: '微信', amount: '', note: '', proofs: [],
    },
    busy: false,
  },

  async onLoad(options) {
    this.id = options.id;
    if (!(await boot(this))) return;
    this.load();
  },

  async load() {
    const res = await api.call('orders.get', { id: this.id });
    if (!res.ok) {
      this.setData({ state: 'error', stateText: res.error });
      return;
    }
    this.setData({ state: 'ready', order: view(res.data) });
  },

  onRetry() { this.onLoad({ id: this.id }); },

  async run(action, data, kind = 'update') {
    if (this.data.busy) return false;
    this.setData({ busy: true });
    const res = await ui.withLoading(() => api.call(action, { id: this.id, ...data }));
    this.setData({ busy: false });
    if (!res.ok) {
      ui.fail(res.error);
      return false;
    }
    ui.ok(kind);
    getApp().markDirty('orders', 'groups', 'groupDetail', 'orderCreate');
    this.setData({ panel: '' });
    await this.load();
    return true;
  },

  /* ── 客户 ── */
  openDeclare() {
    this.setData({
      panel: 'declare',
      pay: {
        method: '微信', amount: fenToYuan(this.data.order.total), note: '', proofs: [],
      },
    });
  },

  async onWithdraw() {
    if (await ui.confirm('撤回后订单回到待付款，可以重新声明。')) this.run('orders.withdraw');
  },

  async onCancelSelf() {
    if (await ui.confirm('确定取消这笔订单吗？取消后不能恢复。', { danger: true })) this.run('orders.cancel', {});
  },

  /* ── 团主 ── */
  openConfirm() {
    const o = this.data.order;
    this.setData({
      panel: 'confirm',
      pay: {
        method: '微信', amount: fenToYuan(o.payment ? o.payment.amount : o.total), note: '', proofs: [],
      },
    });
  },

  async onReject() {
    const remark = await ui.prompt('退回付款声明', '请写原因，客户会看到');
    if (remark === null) return;
    if (!remark) return ui.fail('请填写退回原因');
    this.run('orders.reject', { remark });
  },

  async onCancel() {
    const remark = await ui.prompt('取消订单', '请写取消原因，客户会看到');
    if (remark === null) return;
    if (!remark) return ui.fail('请填写取消原因');
    this.run('orders.cancel', { remark });
  },

  async onEditNote() {
    const note = await ui.prompt('团主备注', '客户看不到，最多 100 字', this.data.order.ownerNote);
    if (note === null) return;
    if (note.length > 100) return ui.fail('团主备注最多 100 字');
    this.run('orders.setNote', { ownerNote: note }, 'save');
  },

  /* ── 付款面板 ── */
  closePanel() { this.setData({ panel: '' }); },
  noop() {},
  onMethod(e) { this.setData({ 'pay.method': e.currentTarget.dataset.m }); },
  onPayInput(e) { this.setData({ [`pay.${e.currentTarget.dataset.key}`]: e.detail.value }); },

  async onAddProof() {
    try {
      const urls = await api.chooseAndUpload(3 - this.data.pay.proofs.length, 'proofs');
      if (urls.length) this.setData({ 'pay.proofs': this.data.pay.proofs.concat(urls) });
    } catch (err) {
      ui.fail(err.message);
    }
  },

  onDelProof(e) {
    const proofs = this.data.pay.proofs.slice();
    proofs.splice(e.currentTarget.dataset.i, 1);
    this.setData({ 'pay.proofs': proofs });
  },

  onPreview(e) {
    const { urls, url } = e.currentTarget.dataset;
    wx.previewImage({ urls, current: url });
  },

  onSubmitPanel() {
    const { pay, panel, order } = this.data;
    const amount = yuanToFen(pay.amount);
    if (!(amount > 0)) return ui.fail('请填写有效金额（最多两位小数）');
    if (amount > order.total) return ui.fail('金额不能超过订单金额');
    if (panel === 'declare') {
      return this.run('orders.declare', {
        method: pay.method, amount, note: pay.note, proofs: pay.proofs,
      }, 'submit');
    }
    return this.run('orders.confirm', { amount, note: pay.note, method: pay.method });
  },

  onGroup() {
    const o = this.data.order;
    if (o.canManage && !o.groupDeleted) wx.navigateTo({ url: `/pages/group-detail/index?id=${o.groupId}` });
    else wx.navigateTo({ url: `/pages/order-create/index?id=${o.groupId}` });
  },

  onCopyNo() { wx.setClipboardData({ data: this.data.order.no }); },
  onCall() {
    if (!this.data.order.canManage) return;
    wx.makePhoneCall({ phoneNumber: this.data.order.customerPhone, fail: () => {} });
  },
});
