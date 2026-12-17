const config = require('./utils/config');
const api = require('./utils/api');

const USER_CACHE = 'zx_user';
/** 会影响画面与权限的身分栏位；有变就要重新进入。 */
const identityOf = u => JSON.stringify([u.id, u.roles, u.status, u.isManager, u.isAdmin, u.guideExpired]);

App({
  globalData: {
    user: null,
    dirty: {},
  },

  onLaunch() {
    if (wx.cloud) wx.cloud.init({ env: config.CLOUD_ENV_ID, traceUser: false });
    this.login();
  },

  /**
   * 静默登录；同一时间只打一次。失败的结果不快取，下次重试。
   * 云端模式下先用上次存在手机的身分立即开画面（省一趟约 0.5–2 秒的网络来回），
   * 同时在背景向后端确认；身分有变（角色、停用）就重新进入首页。资料读写后端每次都会再验身分。
   */
  login(force = false) {
    if (this.loginTask && !force) return this.loginTask;
    const fresh = api.call('auth.login').then((res) => {
      if (res.ok) {
        this.globalData.user = res.data;
        if (config.getBackend() === 'cloud') wx.setStorageSync(USER_CACHE, res.data);
      } else {
        this.loginTask = null;
        if (config.getBackend() === 'cloud') wx.removeStorageSync(USER_CACHE);
      }
      return res;
    });
    const cached = !force && config.getBackend() === 'cloud' ? wx.getStorageSync(USER_CACHE) : null;
    if (cached && cached.id) {
      this.globalData.user = cached;
      this.loginTask = Promise.resolve({ ok: true, data: cached });
      fresh.then((res) => {
        if (!res.ok) return;
        this.loginTask = Promise.resolve(res);
        if (identityOf(res.data) !== identityOf(cached)) wx.reLaunch({ url: '/pages/orders/index' });
      });
    } else {
      this.loginTask = fresh;
    }
    return this.loginTask;
  },

  setUser(user) {
    this.globalData.user = user;
    if (config.getBackend() === 'cloud') wx.setStorageSync(USER_CACHE, user);
    this.loginTask = Promise.resolve({ ok: true, data: user });
  },

  /** 资料被改过：标记相关列表，回到那页时才就地刷新（不闪、不跳顶）。 */
  markDirty(...keys) {
    keys.forEach((k) => { this.globalData.dirty[k] = true; });
  },

  takeDirty(key) {
    const was = Boolean(this.globalData.dirty[key]);
    this.globalData.dirty[key] = false;
    return was;
  },
});
