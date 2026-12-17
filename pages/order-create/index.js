// 下单页＝客户看到的团单。从分享卡片（id + t）、小程序码（scene）、或自己的订单进入；
// 团主从团单详情点「代客下单」时带 proxy=1。
const api = require('../../utils/api');
const ui = require('../../utils/ui');
const { boot } = require('../../utils/page');
const { bestPrice, tiersText, isValidPhone } = require('../../utils/rules');
const {
  dateTime, money, ORDER_STATUS,
} = require('../../utils/format');

Page({
  data: {
    state: 'loading',
    stateText: '',
    proxy: false,
    group: null,
    products: [],
    canOrder: false,
    closedReason: '',
    myOrders: [],
    payQrUrl: '',
    form: { customerName: '', customerPhone: '', remark: '' },
    totalText: '¥0',
    pickedCount: 0,
    submitting: false,
  },

  async onLoad(options) {
    this.options = options || {};
    this.token = this.options.t || (this.options.scene ? decodeURIComponent(this.options.scene) : '');
    this.setData({ proxy: this.options.proxy === '1' });
    if (this.data.proxy) wx.setNavigationBarTitle({ title: '代客下单' });
    const user = await boot(this);
    if (!user) return;
    this.user = user;
    const { proxy } = this.data;
    this.setData({
      form: {
        customerName: proxy ? '' : (user.contactName || user.nickname),
        customerPhone: proxy ? '' : (user.contactPhone || user.phone),
        remark: '',
      },
    });
    this.load();
  },

  onShow() {
    if (this.data.group && getApp().takeDirty('orderCreate')) this.load();
  },

  async load() {
    const res = await api.call('groups.forCustomer', {
      id: this.options.id, token: this.token,
    });
    if (!res.ok) {
      this.setData({ state: 'error', stateText: res.error });
      return;
    }
    const d = res.data;
    if (this.data.proxy && !d.isGroupManager) {
      this.setData({ state: 'denied', stateText: '只有本团团主可以代客下单' });
      return;
    }
    if (d.shareToken) this.token = d.shareToken;
    const old = new Map(this.data.products.map(p => [p.id, p.qty]));
    const g = d.group;
    this.groupId = g.id;
    wx.setNavigationBarTitle({ title: this.data.proxy ? '代客下单' : g.title });
    this.setData({
      state: 'ready',
      group: {
        ...g,
        departText: dateTime(g.departAt),
        closeText: dateTime(g.closeAt),
      },
      products: g.products.map(p => ({
        ...p,
        tiersText: tiersText(p.tiers),
        qty: old.get(p.id) || 0,
        amountText: '',
      })),
      canOrder: this.data.proxy ? !g.deleted : d.canOrder,
      closedReason: this.data.proxy ? '' : d.closedReason,
      payQrUrl: d.payQrUrl || '',
      myOrders: this.data.proxy ? [] : d.myOrders.map(o => ({
        ...o,
        totalText: money(o.total),
        statusText: ORDER_STATUS[o.status].text,
        tone: ORDER_STATUS[o.status].tone,
        timeText: dateTime(o.createdAt),
      })),
    });
    this.recalc();
  },

  onRetry() {
    if (!this.user) this.onLoad(this.options);
    else this.load();
  },

  recalc() {
    let total = 0;
    let count = 0;
    const patch = {};
    this.data.products.forEach((p, i) => {
      const amount = p.qty ? bestPrice(p.tiers, p.qty) : 0;
      total += amount || 0;
      count += p.qty;
      patch[`products[${i}].amountText`] = p.qty ? money(amount) : '';
    });
    this.setData({ ...patch, totalText: money(total), pickedCount: count });
  },

  setQty(index, qty) {
    const value = Math.max(0, Math.min(9999, Math.floor(Number(qty) || 0)));
    this.setData({ [`products[${index}].qty`]: value });
    this.recalc();
  },

  onMinus(e) { const i = e.currentTarget.dataset.i; this.setQty(i, this.data.products[i].qty - 1); },
  onPlus(e) { const i = e.currentTarget.dataset.i; this.setQty(i, this.data.products[i].qty + 1); },
  onQtyInput(e) { this.setQty(e.currentTarget.dataset.i, e.detail.value); },

  onPreview(e) {
    const { i, url } = e.currentTarget.dataset;
    wx.previewImage({ urls: this.data.products[i].images, current: url });
  },

  onInput(e) { this.setData({ [`form.${e.currentTarget.dataset.key}`]: e.detail.value }); },

  async onSubmit() {
    if (this.data.submitting) return;
    const { form, products, proxy } = this.data;
    const items = products.filter(p => p.qty > 0).map(p => ({ productId: p.id, qty: p.qty }));
    if (!items.length) return ui.fail('请至少选择一件商品');
    if (!form.customerName.trim()) return ui.fail(proxy ? '请填写客户姓名' : '请填写姓名');
    if (!isValidPhone(form.customerPhone)) return ui.fail('请填写正确的手机号');
    const ok = await ui.confirm(`${proxy ? `代 ${form.customerName} 下单，` : ''}共 ${this.data.pickedCount} 件，合计 ${this.data.totalText}`, { title: '确认下单' });
    if (!ok) return;
    this.setData({ submitting: true });
    const res = await api.call('orders.create', {
      groupId: this.groupId, token: this.token, items, proxy, ...form,
    });
    this.setData({ submitting: false });
    if (!res.ok) return ui.fail(res.error);
    getApp().markDirty('orders', 'groups', 'groupDetail');
    ui.ok('提交成功');
    setTimeout(() => wx.redirectTo({ url: `/pages/order-detail/index?id=${res.data.id}` }), 600);
  },

  onOrder(e) { wx.navigateTo({ url: `/pages/order-detail/index?id=${e.currentTarget.dataset.id}` }); },

  onCall() {
    const phone = this.data.group && this.data.group.ownerPhone;
    if (phone) wx.makePhoneCall({ phoneNumber: phone, fail: () => {} });
  },

  onShareAppMessage() {
    const g = this.data.group;
    if (!g || this.data.proxy || !this.token) return { title: '早下班', path: '/pages/orders/index' };
    const cover = (g.products.find(p => p.images.length) || {}).images;
    return {
      title: g.title,
      path: `/pages/order-create/index?id=${g.id}&t=${this.token}`,
      imageUrl: cover ? cover[0] : undefined,
    };
  },
});
