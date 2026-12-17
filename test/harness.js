// 在 Node 里模拟小程序执行环境：真的载入 app.js 与各页 js，wx.request 直接打到记忆体后端。
// 用来验证页面逻辑（进页、载入、送出、跳转）；画面样式仍需在开发者工具目视检查。
const path = require('path');
const { handle, envFrom } = require('../cloudfunctions/api/app');
const { createMemoryDb } = require('../local-server/memoryDb');

const ROOT = path.join(__dirname, '..');

const clone = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

/** setData 的路径写法：a.b、list[0].x */
const setPath = (obj, keyPath, value) => {
  const keys = keyPath.replace(/\[(\d+)\]/g, '.$1').split('.');
  let cur = obj;
  for (let i = 0; i < keys.length - 1; i += 1) {
    if (cur[keys[i]] == null) cur[keys[i]] = /^\d+$/.test(keys[i + 1]) ? [] : {};
    cur = cur[keys[i]];
  }
  cur[keys[keys.length - 1]] = clone(value);
};

const createRuntime = ({ now = Date.now } = {}) => {
  const db = createMemoryDb();
  const env = envFrom({ OWNER_OPENIDS: 'dev-owner', GUIDE_OPENIDS: 'dev-guide' }, { allowGuideList: true });
  const storage = { zx_backend: 'local', zx_dev_openid: 'dev-owner' };
  const log = { toasts: [], nav: [], modals: [], clipboard: [] };
  let modalAnswer = { confirm: true, content: '' };

  global.wx = {
    getAccountInfoSync: () => ({ miniProgram: { envVersion: 'develop' } }),
    getDeviceInfo: () => ({ platform: 'devtools' }),
    getStorageSync: k => storage[k],
    setStorageSync: (k, v) => { storage[k] = v; },
    removeStorageSync: (k) => { delete storage[k]; },
    request: ({ url, data, header, success, fail }) => {
      if (!url.endsWith('/api')) { fail(); return; }
      handle({
        openId: header['x-dev-openid'], action: data.action, data: clone(data.data), db, env, now,
      }).then(res => success({ data: clone(res) }), fail);
    },
    showToast: (o) => { log.toasts.push(o.title); },
    showLoading: () => {},
    hideLoading: () => {},
    showModal: (o) => { log.modals.push(o); o.success(modalAnswer); },
    showActionSheet: () => {},
    navigateTo: ({ url }) => log.nav.push(['navigateTo', url]),
    redirectTo: ({ url }) => log.nav.push(['redirectTo', url]),
    switchTab: ({ url }) => log.nav.push(['switchTab', url]),
    reLaunch: ({ url }) => log.nav.push(['reLaunch', url]),
    navigateBack: () => log.nav.push(['navigateBack']),
    setNavigationBarTitle: ({ title }) => { log.title = title; },
    stopPullDownRefresh: () => {},
    setClipboardData: ({ data }) => log.clipboard.push(data),
    previewImage: () => {},
    makePhoneCall: () => {},
  };

  let pageDef = null;
  let appDef = null;
  global.Page = (def) => { pageDef = def; };
  global.App = (def) => { appDef = def; };
  global.Component = () => {};
  global.getApp = () => appDef;

  // 每个 runtime 都重新载入程式（清掉 require 快取），彼此不互相影响
  Object.keys(require.cache).forEach((k) => {
    if (k.startsWith(ROOT) && !k.includes(`${path.sep}test${path.sep}`) && !k.includes('cloudfunctions') && !k.includes('local-server')) delete require.cache[k];
  });
  require(path.join(ROOT, 'app.js'));
  appDef.onLaunch();

  const openPage = async (route, options = {}) => {
    pageDef = null;
    delete require.cache[require.resolve(path.join(ROOT, route))];
    require(path.join(ROOT, route));
    const def = pageDef;
    const page = { data: clone(def.data) };
    Object.keys(def).forEach((k) => {
      if (typeof def[k] === 'function') page[k] = def[k].bind(page);
    });
    page.setData = (patch) => { Object.keys(patch).forEach(k => setPath(page.data, k, patch[k])); };
    if (page.onLoad) await page.onLoad(options);
    return page;
  };

  /** 换一个测试身分（相当于「我的 → 开发工具」切身分后重新进入） */
  const loginAs = async (openId) => {
    storage.zx_dev_openid = openId;
    appDef.globalData.user = null;
    const res = await appDef.login(true);
    return res.data;
  };

  const setModalAnswer = (answer) => { modalAnswer = answer; };

  return {
    db, log, openPage, loginAs, setModalAnswer, app: () => appDef, api: (openId, action, data) => handle({
      openId, action, data, db, env, now,
    }),
  };
};

const flush = (ms = 0) => new Promise(r => setTimeout(r, ms));

module.exports = { createRuntime, flush, ROOT };
