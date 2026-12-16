// 团单列表（团主／管理员）。第一页附总览数字，取代旧的数据中心页。
const { boot, loadList } = require('../../utils/page');
const { dateTime, money, GROUP_STATUS } = require('../../utils/format');

const FILTERS = [
  { key: '', text: '全部' },
  { key: 'open', text: '收单中' },
  { key: 'closed', text: '已停止' },
];

const toCard = g => ({
  id: g.id,
  title: g.title,
  statusText: GROUP_STATUS[g.status].text,
  tone: GROUP_STATUS[g.status].tone,
  closeText: dateTime(g.closeAt),
  departText: dateTime(g.departAt),
  productCount: g.products.length,
  orderCount: g.stats.orderCount,
  pendingCount: g.stats.pendingCount,
  receivableText: money(g.stats.receivable),
  receivedText: money(g.stats.received),
});

Page({
  data: {
    state: 'loading',
    stateText: '',
    user: null,
    status: '',
    keyword: '',
    filters: FILTERS,
    summary: null,
    list: [],
    hasMore: true,
    loadingMore: false,
  },

  async onLoad() {
    const user = await boot(this, 'manager');
    if (!user) return;
    this.reload();
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().sync('pages/groups/index');
    if (this.data.user && getApp().takeDirty('groups')) this.reload();
  },

  async reload() {
    const { status, keyword } = this.data;
    const data = await loadList(this, {
      action: 'groups.list',
      data: { status, keyword },
      map: toCard,
      emptyText: keyword || status ? '没有符合条件的团单' : '还没有团单，点右下角开团',
    }, true);
    if (data && data.summary) {
      const s = data.summary;
      this.setData({
        summary: {
          openCount: s.openCount,
          pendingCount: s.pendingCount,
          receivableText: money(s.receivable),
          receivedText: money(s.received),
        },
      });
    }
  },

  onRetry() {
    if (!this.data.user) this.onLoad();
    else this.reload();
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

  onOpen(e) {
    wx.navigateTo({ url: `/pages/group-detail/index?id=${e.currentTarget.dataset.id}` });
  },

  onCreate() { wx.navigateTo({ url: '/pages/group-edit/index' }); },

  onPending() { wx.switchTab({ url: '/pages/orders/index' }); },

  async onPullDownRefresh() {
    await this.reload();
    wx.stopPullDownRefresh();
  },

  onReachBottom() {
    const { status, keyword } = this.data;
    loadList(this, { action: 'groups.list', data: { status, keyword }, map: toCard }, false);
  },
});
