const test = require('node:test');
const assert = require('node:assert/strict');

const load = ({ platform, storage, requestOk }) => {
  const toasts = [];
  global.wx = {
    getAccountInfoSync: () => ({ miniProgram: { envVersion: 'develop' } }),
    getDeviceInfo: () => ({ platform }),
    getStorageSync: k => storage[k],
    setStorageSync: (k, v) => { storage[k] = v; },
    showToast: o => toasts.push(o.title),
    request: o => (requestOk ? o.success({ data: { ok: true, data: 'local' } }) : o.fail()),
    cloud: { callFunction: () => Promise.resolve({ result: { ok: true, data: 'cloud' } }) },
  };
  ['../utils/config', '../utils/api'].forEach(m => delete require.cache[require.resolve(m)]);
  return { api: require('../utils/api'), config: require('../utils/config'), toasts };
};

test('開發者工具選了本地但本地後端沒開：自動切回雲端，不卡在連不上', async () => {
  const storage = { zx_backend: 'local' };
  const { api, config, toasts } = load({ platform: 'devtools', storage, requestOk: false });
  const res = await api.call('auth.login');
  assert.deepEqual(res, { ok: true, data: 'cloud' });
  assert.equal(config.getBackend(), 'cloud');
  assert.equal(toasts.length, 1);
  await api.call('auth.login');
  assert.equal(toasts.length, 1, '只提示一次');
});

test('開發者工具選了本地且本地後端有開：照用本地', async () => {
  const { api } = load({ platform: 'devtools', storage: { zx_backend: 'local' }, requestOk: true });
  assert.deepEqual(await api.call('auth.login'), { ok: true, data: 'local' });
});

test('手機預覽／真機調試：一律用雲端，也不顯示開發工具', async () => {
  const { api, config } = load({ platform: 'ios', storage: { zx_backend: 'local' }, requestOk: true });
  assert.equal(config.isDevTools(), false);
  assert.deepEqual(await api.call('auth.login'), { ok: true, data: 'cloud' });
});

/** 載入 app.js（雲端模式、手機），回傳 App 定義與可控的登入結果。 */
const loadApp = (storage, loginResult) => {
  const nav = [];
  let resolveLogin;
  global.wx = {
    getAccountInfoSync: () => ({ miniProgram: { envVersion: 'release' } }),
    getDeviceInfo: () => ({ platform: 'ios' }),
    getStorageSync: k => storage[k],
    setStorageSync: (k, v) => { storage[k] = v; },
    removeStorageSync: (k) => { delete storage[k]; },
    showToast: () => {},
    reLaunch: ({ url }) => nav.push(url),
    cloud: {
      init: () => {},
      callFunction: () => new Promise((r) => { resolveLogin = () => r({ result: loginResult }); }),
    },
  };
  let def;
  global.App = (d) => { def = d; };
  ['../utils/config', '../utils/api', '../app'].forEach(m => delete require.cache[require.resolve(m)]);
  require('../app');
  return { def, nav, finishLogin: () => resolveLogin() };
};

const tick = () => new Promise(r => setImmediate(r));

test('開小程式：有上次的身分就立即用，不等網路；背景確認後身分沒變不打擾', async () => {
  const me = { id: 'u1', roles: ['customer', 'guide'], status: 'active', isManager: true, isAdmin: false, guideExpired: false };
  const storage = { zx_user: me };
  const { def, nav, finishLogin } = loadApp(storage, { ok: true, data: { ...me, nickname: '新昵称' } });
  def.onLaunch();
  const first = await def.login();
  assert.equal(first.data.id, 'u1', '不必等后端就拿到身分');
  finishLogin();
  await tick(); await tick();
  assert.equal(def.globalData.user.nickname, '新昵称');
  assert.equal(storage.zx_user.nickname, '新昵称');
  assert.deepEqual(nav, []);
});

test('開小程式：背景確認發現身分變了（例如被收回團主）就重新進入首頁', async () => {
  const me = { id: 'u1', roles: ['customer', 'guide'], status: 'active', isManager: true, isAdmin: false, guideExpired: false };
  const storage = { zx_user: me };
  const { def, nav, finishLogin } = loadApp(storage, { ok: true, data: { ...me, roles: ['customer'], isManager: false } });
  def.onLaunch();
  finishLogin();
  await tick(); await tick();
  assert.deepEqual(nav, ['/pages/orders/index']);
  assert.equal(def.globalData.user.isManager, false);
});

test('開小程式：第一次（手機沒存身分）照常等後端登入', async () => {
  const storage = {};
  const { def, finishLogin } = loadApp(storage, { ok: true, data: { id: 'u9', roles: ['customer'], status: 'active' } });
  def.onLaunch();
  let done = false;
  const p = def.login().then((r) => { done = true; return r; });
  await tick();
  assert.equal(done, false);
  finishLogin();
  assert.equal((await p).data.id, 'u9');
  assert.equal(storage.zx_user.id, 'u9');
});

test('選照片失敗：取消不提示；其他原因丟出看得懂的說明並回報後端', async () => {
  const storage = { zx_backend: 'cloud' };
  const calls = [];
  global.wx = {
    getAccountInfoSync: () => ({ miniProgram: { envVersion: 'develop' } }),
    getDeviceInfo: () => ({ platform: 'ios' }),
    getStorageSync: k => storage[k],
    setStorageSync: (k, v) => { storage[k] = v; },
    showToast: () => {},
    showLoading: () => {},
    hideLoading: () => {},
    cloud: { callFunction: ({ data }) => { calls.push(data); return Promise.resolve({ result: { ok: true, data: {} } }); } },
  };
  ['../utils/config', '../utils/api'].forEach(m => delete require.cache[require.resolve(m)]);
  const api = require('../utils/api');

  wx.chooseMedia = () => Promise.reject({ errMsg: 'chooseMedia:fail cancel' });
  assert.deepEqual(await api.chooseAndUpload(1, 'payqr'), []);
  assert.equal(calls.length, 0);

  wx.chooseMedia = () => Promise.reject({ errMsg: 'chooseMedia:fail api scope is not declared in the privacy agreement', errno: 112 });
  await assert.rejects(api.chooseAndUpload(1, 'payqr'), /隐私保护指引/);
  assert.equal(calls[0].action, 'diag.report');
  assert.match(calls[0].data.errMsg, /privacy/);

  wx.chooseMedia = () => Promise.resolve({ tempFiles: [{ tempFilePath: 'wxfile://tmp/a.jpg' }] });
  wx.cloud.uploadFile = () => Promise.reject({ errMsg: 'cloud.uploadFile:fail -403 permission denied' });
  await assert.rejects(api.chooseAndUpload(1, 'payqr'), /图片上传失败：.*permission denied/);
});
