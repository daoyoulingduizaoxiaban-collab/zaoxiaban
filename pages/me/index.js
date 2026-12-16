// 我的：个人资料与依角色出现的功能入口；开发者工具里另有开发工具区（正式版看不到）。
const { boot } = require('../../utils/page');
const config = require('../../utils/config');
const ui = require('../../utils/ui');

const APPLY_TEXT = {
  none: '', pending: '审核中', approved: '', rejected: '未通过',
};

Page({
  data: {
    state: 'loading',
    stateText: '',
    user: null,
    applyText: '',
    canApply: false,
    devTools: false,
    backend: 'cloud',
    devOpenId: '',
    identities: config.DEV_IDENTITIES,
  },

  onLoad() {
    this.setData({ devTools: config.isDevTools() });
    this.refresh();
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().sync('pages/me/index');
    // 资料在别页改过才重画（比内容不比参照，避免每次回来都重渲染造成闪烁）
    const latest = getApp().globalData.user;
    if (this.data.user && latest && JSON.stringify(latest) !== JSON.stringify(this.data.user)) this.apply(latest);
    this.setData({ backend: config.getBackend(), devOpenId: config.getDevOpenId() });
  },

  async refresh() {
    const user = await boot(this);
    if (user) this.apply(user);
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().sync('pages/me/index');
  },

  apply(user) {
    const app = user.guideApplication || {};
    this.setData({
      user,
      state: 'ready',
      canApply: !user.roles.includes('guide') && !user.isAdmin,
      applyText: APPLY_TEXT[app.status] || '',
    });
  },

  go(e) { wx.navigateTo({ url: e.currentTarget.dataset.url }); },

  /* ── 开发工具 ── */
  async relaunch() {
    getApp().globalData.user = null;
    await getApp().login(true);
    wx.reLaunch({ url: '/pages/me/index' });
  },

  onBackend(e) {
    const { value } = e.currentTarget.dataset;
    if (value === this.data.backend) return;
    config.setBackend(value);
    this.relaunch();
  },

  onIdentity(e) {
    const { id } = e.currentTarget.dataset;
    if (id === this.data.devOpenId) return;
    config.setDevOpenId(id);
    this.relaunch();
  },

  async onResetLocal() {
    if (!(await ui.confirm('会清空本地测试资料库里的所有团单、订单、用户与图片，云端资料不受影响。', { title: '清空本地测试资料', danger: true }))) return;
    wx.request({
      url: `${config.LOCAL_BASE_URL}/dev/reset`,
      method: 'POST',
      success: () => { ui.ok('已清空'); this.relaunch(); },
      fail: () => ui.fail('连不上本地后端'),
    });
  },
});
