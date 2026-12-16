const { boot, loadList } = require('../../utils/page');
const { dateTime } = require('../../utils/format');

const OPTS = {
  action: 'logs.list',
  data: {},
  map: l => ({ ...l, timeText: dateTime(l.at) }),
  emptyText: '还没有操作记录',
};

Page({
  data: {
    state: 'loading', stateText: '', list: [], hasMore: true, loadingMore: false, user: null,
  },

  async onLoad() {
    if (!(await boot(this, 'manager'))) return;
    loadList(this, OPTS, true);
  },

  onRetry() {
    if (!this.data.user) this.onLoad();
    else loadList(this, OPTS, true);
  },

  async onPullDownRefresh() {
    await loadList(this, OPTS, true);
    wx.stopPullDownRefresh();
  },

  onReachBottom() { loadList(this, OPTS, false); },
});
