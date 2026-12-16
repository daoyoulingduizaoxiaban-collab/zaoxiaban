// 供应商列表：团主自己的上游名单（管理员看全部）。不做硬删除，只能停用。
const api = require('../../utils/api');
const ui = require('../../utils/ui');
const { boot, loadList } = require('../../utils/page');

const OPTS = { action: 'providers.list', data: {}, emptyText: '还没有供应商\n开团时可以替商品挑选供应商' };

Page({
  data: {
    state: 'loading', stateText: '', list: [], hasMore: true, loadingMore: false, user: null,
  },

  async onLoad() {
    if (!(await boot(this, 'manager'))) return;
    loadList(this, OPTS, true);
  },

  onShow() {
    if (this.data.user && getApp().takeDirty('providers')) loadList(this, OPTS, true);
  },

  onRetry() {
    if (!this.data.user) this.onLoad();
    else loadList(this, OPTS, true);
  },

  onReachBottom() { loadList(this, OPTS, false); },

  onAdd() { wx.navigateTo({ url: '/pages/provider-edit/index' }); },
  onEdit(e) { wx.navigateTo({ url: `/pages/provider-edit/index?id=${e.currentTarget.dataset.id}` }); },

  async onToggle(e) {
    const { i } = e.currentTarget.dataset;
    const p = this.data.list[i];
    const active = !p.active;
    if (!active && !(await ui.confirm(`停用「${p.name}」？停用后开团时不能再选，已建立的团单不受影响。`))) return;
    const res = await api.call('providers.setActive', { id: p.id, active });
    if (!res.ok) return ui.fail(res.error);
    ui.ok('update');
    this.setData({ [`list[${i}].active`]: active });
  },
});
