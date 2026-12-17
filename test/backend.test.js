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
