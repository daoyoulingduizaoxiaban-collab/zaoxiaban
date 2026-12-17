// 团单详情（团主／管理员）：收单开关、分享、小程序码、统计、商品汇总、订单、代客下单、复制、删除。
const api = require('../../utils/api');
const ui = require('../../utils/ui');
const { boot, loadList } = require('../../utils/page');
const { tiersText } = require('../../utils/rules');
const {
  dateTime, money, GROUP_STATUS, orderCard,
} = require('../../utils/format');

const FILTERS = [
  { key: '', text: '全部' },
  { key: 'declared', text: '待确认' },
  { key: 'unpaid', text: '待付款' },
  { key: 'paid', text: '已收款' },
  { key: 'cancelled', text: '已取消' },
];

Page({
  data: {
    pageState: 'loading',
    pageStateText: '',
    group: null,
    showProducts: false,
    showSummary: true,
    qrUrl: '',
    qrError: '',
    status: '',
    filters: FILTERS,
    // 订单列表（loadList 用 state/list 这组名称）
    state: 'loading',
    stateText: '',
    list: [],
    hasMore: true,
    loadingMore: false,
  },

  async onLoad(options) {
    this.id = options.id;
    const user = await boot(this, 'manager');
    if (!user) {
      this.setData({ pageState: this.data.state, pageStateText: this.data.stateText });
      return;
    }
    // 团单与订单列表并行载入；小程序码要等团单回来才知道有没有现成的
    const groupLoaded = this.loadGroup();
    this.loadOrders(true);
    await groupLoaded;
    this.ensureQr();
  },

  onShow() {
    if (this.data.group && getApp().takeDirty('groupDetail')) {
      this.loadGroup();
      this.loadOrders(true);
    }
  },

  async loadGroup() {
    const res = await api.call('groups.get', { id: this.id });
    if (!res.ok) {
      this.setData({ pageState: 'error', pageStateText: res.error });
      return;
    }
    const g = res.data;
    this.setData({
      pageState: 'ready',
      group: {
        ...g,
        statusText: GROUP_STATUS[g.status].text,
        tone: GROUP_STATUS[g.status].tone,
        departText: dateTime(g.departAt),
        closeText: dateTime(g.closeAt),
        closePassed: g.closeAt <= Date.now(),
        products: g.products.map(p => ({ ...p, tiersText: tiersText(p.tiers) })),
        receivableText: money(g.stats.receivable),
        receivedText: money(g.stats.received),
        unreceivedText: money(g.stats.unreceived),
        waitPayText: money(g.stats.waitPayAmount),
        pendingText: money(g.stats.pendingAmount),
        productSummary: g.productSummary.map(p => ({ ...p, amountText: money(p.amount) })),
      },
      qrUrl: g.qrFileId || this.data.qrUrl,
    });
  },

  loadOrders(reset) {
    return loadList(this, {
      action: 'orders.list',
      data: { scope: 'manage', groupId: this.id, status: this.data.status },
      map: orderCard,
      emptyText: this.data.status ? '没有这个状态的订单' : '还没有订单，把团单分享给客户吧',
    }, reset);
  },

  onRetry() { this.onLoad({ id: this.id }); },
  onOrdersRetry() { this.loadOrders(true); },

  onFilter(e) {
    const { key } = e.currentTarget.dataset;
    if (key === this.data.status) return;
    this.setData({ status: key, list: [], state: 'loading' });
    this.loadOrders(true);
  },

  toggle(e) {
    const { key } = e.currentTarget.dataset;
    this.setData({ [key]: !this.data[key] });
  },

  async onToggleStatus() {
    const g = this.data.group;
    const open = g.status !== 'open';
    const ok = await ui.confirm(open ? '重新开放后，客户可以继续下单。' : '停止后客户不能再下单（你仍可代客下单）。', { title: open ? '开放收单' : '停止收单' });
    if (!ok) return;
    const res = await ui.withLoading(() => api.call('groups.setStatus', { id: this.id, status: open ? 'open' : 'closed' }));
    if (!res.ok) return ui.fail(res.error);
    ui.ok('update');
    getApp().markDirty('groups');
    await this.loadGroup();
  },

  /** 团单页直接显示小程序码：还没生成过就在背景生成一次（之后存着重复用）。 */
  async ensureQr() {
    if (this.data.qrUrl || this.qrLoading) return;
    this.qrLoading = true;
    const res = await api.call('groups.qrcode', { id: this.id });
    this.qrLoading = false;
    if (res.ok) this.setData({ qrUrl: res.data.fileId, qrError: '' });
    else this.setData({ qrError: res.error });
  },

  onQrPreview() {
    if (this.data.qrUrl) wx.previewImage({ urls: [this.data.qrUrl], current: this.data.qrUrl });
  },

  onQrRetry() {
    this.setData({ qrError: '' });
    this.ensureQr();
  },

  onEdit() { wx.navigateTo({ url: `/pages/group-edit/index?id=${this.id}` }); },
  onCopy() { wx.navigateTo({ url: `/pages/group-edit/index?copyFrom=${this.id}` }); },
  onProxy() { wx.navigateTo({ url: `/pages/order-create/index?id=${this.id}&proxy=1` }); },
  onCustomerView() { wx.navigateTo({ url: `/pages/order-create/index?id=${this.id}` }); },

  async onRemove() {
    const g = this.data.group;
    if (!(await ui.confirm(`确定删除「${g.title}」？`, { title: '删除团单', danger: true, confirmText: '删除' }))) return;
    const unpaid = g.stats.unpaidCount;
    const second = unpaid
      ? `还有 ${unpaid} 笔订单没有收款！删除后团单从列表消失，订单资料会保留。确定要删除吗？`
      : '删除后团单从列表消失，订单资料会保留。';
    if (!(await ui.confirm(second, { title: unpaid ? '注意：有未收款订单' : '再次确认', danger: true, confirmText: '确定删除' }))) return;
    const res = await ui.withLoading(() => api.call('groups.remove', { id: this.id }));
    if (!res.ok) return ui.fail(res.error);
    ui.ok('remove');
    getApp().markDirty('groups', 'orders');
    setTimeout(() => wx.navigateBack(), 600);
  },

  onCopySummary() {
    const g = this.data.group;
    const lines = g.productSummary.filter(p => p.qty > 0).map(p => `${p.title}：${p.qty} 件`);
    if (!lines.length) return ui.fail('还没有订单');
    wx.setClipboardData({ data: `【${g.title}】商品汇总\n${lines.join('\n')}` });
  },

  async onPullDownRefresh() {
    await Promise.all([this.loadGroup(), this.loadOrders(true)]);
    wx.stopPullDownRefresh();
  },

  onReachBottom() { this.loadOrders(false); },

  onShareAppMessage() {
    const g = this.data.group;
    if (!g) return { title: '早下班', path: '/pages/orders/index' };
    const cover = (g.products.find(p => p.images.length) || {}).images;
    return {
      title: g.title,
      path: `/pages/order-create/index?id=${g.id}&t=${g.shareToken}`,
      imageUrl: cover ? cover[0] : undefined,
    };
  },
});
