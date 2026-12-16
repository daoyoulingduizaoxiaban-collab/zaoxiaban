// 订单列表（底部导览）。团主／管理员可切「本团订单」与「我下的单」；纯客户只有自己的订单。
const { boot, loadList } = require('../../utils/page');
const { orderCard } = require('../../utils/format');

const FILTERS = [
  { key: '', text: '全部' },
  { key: 'unpaid', text: '待付款' },
  { key: 'declared', text: '待确认' },
  { key: 'paid', text: '已收款' },
  { key: 'cancelled', text: '已取消' },
];

Page({
  data: {
    state: 'loading',
    stateText: '',
    user: null,
    scope: 'mine',
    status: '',
    keyword: '',
    filters: FILTERS,
    list: [],
    hasMore: true,
    loadingMore: false,
  },

  async onLoad() {
    const user = await boot(this);
    if (!user) return;
    const scope = user.isManager ? 'manage' : 'mine';
    wx.setNavigationBarTitle({ title: user.isManager ? '订单' : '我的订单' });
    this.setData({ scope });
    this.reload();
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().sync('pages/orders/index');
    if (this.data.user && getApp().takeDirty('orders')) this.reload();
  },

  listOpts() {
    const { scope, status, keyword } = this.data;
    return {
      action: 'orders.list',
      data: { scope, status, keyword },
      map: orderCard,
      emptyText: scope === 'mine' ? '还没有订单\n从团主分享的链接进来就能下单' : '还没有客户订单',
    };
  },

  reload() { return loadList(this, this.listOpts(), true); },

  onRetry() {
    if (!this.data.user) this.onLoad();
    else this.reload();
  },

  onScope(e) {
    const { scope } = e.currentTarget.dataset;
    if (scope === this.data.scope) return;
    this.setData({ scope, list: [], state: 'loading' });
    this.reload();
  },

  onFilter(e) {
    const { key } = e.currentTarget.dataset;
    if (key === this.data.status) return;
    this.setData({ status: key, list: [], state: 'loading' });
    this.reload();
  },

  onKeyword(e) { this.setData({ keyword: e.detail.value }); },
  onSearch() {
    this.setData({ list: [], state: 'loading' });
    this.reload();
  },

  async onPullDownRefresh() {
    await this.reload();
    wx.stopPullDownRefresh();
  },

  onReachBottom() { loadList(this, this.listOpts(), false); },
});
