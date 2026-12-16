const config = require('./utils/config');
const api = require('./utils/api');

App({
  globalData: {
    user: null,
    dirty: {},
  },

  onLaunch() {
    if (wx.cloud) wx.cloud.init({ env: config.CLOUD_ENV_ID, traceUser: false });
    this.login();
  },

  /** 静默登录；同一时间只打一次。失败的结果不快取，下次重试。 */
  login(force = false) {
    if (!this.loginTask || force) {
      this.loginTask = api.call('auth.login').then((res) => {
        if (res.ok) this.globalData.user = res.data;
        else this.loginTask = null;
        return res;
      });
    }
    return this.loginTask;
  },

  setUser(user) {
    this.globalData.user = user;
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
