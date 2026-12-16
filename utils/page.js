// 页面共用：进页鉴权（取代旧的登录页与闸门）与分页列表。
const api = require('./api');

/**
 * 进页时取得目前用户并判定能不能看。need: 'manager' | 'admin' | undefined。
 * 能看回传 user；不能看时把 state 设成对应画面并回传 null。
 */
const boot = async (page, need) => {
  const app = getApp();
  if (!app.globalData.user && page.data.state !== 'loading') page.setData({ state: 'loading' });
  const res = await app.login();
  if (!res.ok) {
    page.setData({ state: 'error', stateText: res.error });
    return null;
  }
  const user = res.data;
  // 登录完成后依角色重画底部导览（首次打开时导览在登录前就渲染了）
  if (typeof page.getTabBar === 'function' && page.getTabBar() && page.route) page.getTabBar().sync(page.route);
  if (user.status === 'disabled') {
    page.setData({ state: 'disabled', stateText: `账号已停用${user.disabledRemark ? `（${user.disabledRemark}）` : ''}\n请联系管理员` });
    return null;
  }
  if (need === 'manager' && !user.isManager) {
    page.setData({ state: 'denied', stateText: user.guideExpired ? '团主资格已到期，请联系管理员续期' : '权限不足' });
    return null;
  }
  if (need === 'admin' && !user.isAdmin) {
    page.setData({ state: 'denied', stateText: '权限不足' });
    return null;
  }
  page.setData({ user });
  return user;
};

/**
 * 分页载入。reset=true 时从第一笔重抓（已在画面上的资料不先清空，避免闪烁）。
 * opts: { action, data, map, emptyText }
 */
const loadList = async (page, opts, reset) => {
  if (page.listBusy) return;
  if (!reset && !page.data.hasMore) return;
  page.listBusy = true;
  const current = reset ? [] : page.data.list;
  if (!reset) page.setData({ loadingMore: true });
  const res = await api.call(opts.action, { ...opts.data, skip: current.length });
  page.listBusy = false;
  if (!res.ok) {
    if (reset && !page.data.list.length) page.setData({ state: 'error', stateText: res.error, loadingMore: false });
    else {
      page.setData({ loadingMore: false });
      wx.showToast({ title: res.error, icon: 'none' });
    }
    return null;
  }
  const rows = opts.map ? res.data.list.map(opts.map) : res.data.list;
  const list = current.concat(rows);
  page.setData({
    list,
    hasMore: res.data.hasMore,
    loadingMore: false,
    state: list.length ? 'ready' : 'empty',
    stateText: list.length ? '' : (opts.emptyText || '暂无资料'),
  });
  return res.data;
};

module.exports = { boot, loadList };
