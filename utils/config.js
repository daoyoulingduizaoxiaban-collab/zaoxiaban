// 环境与资料后端设定。云环境 ID 全站只在这里出现一次（决策 2）。
const CLOUD_ENV_ID = 'cloud1-3gwlqssy1f1972a9';
const LOCAL_BASE_URL = 'http://localhost:3917';

const BACKEND_KEY = 'zx_backend';
const DEV_OPENID_KEY = 'zx_dev_openid';

// 本地测试身分（只在本地后端有效；本地服务预设 dev-owner 为拥有者、dev-guide 为团主）
const DEV_IDENTITIES = [
  { openId: 'dev-owner', label: '拥有者' },
  { openId: 'dev-guide', label: '团主' },
  { openId: 'dev-customer-1', label: '客户一' },
  { openId: 'dev-customer-2', label: '客户二' },
];

let envVersion = '';
const getEnvVersion = () => {
  if (!envVersion) {
    try {
      envVersion = wx.getAccountInfoSync().miniProgram.envVersion || 'release';
    } catch (err) {
      envVersion = 'release';
    }
  }
  return envVersion;
};

/**
 * 只有开发者工具的模拟器里才显示开发工具、才允许连本机。
 * 手机预览与真机调试的 envVersion 也是 develop，但连不到电脑上的本机后端，所以要再看平台。
 */
const isDevTools = () => {
  if (getEnvVersion() !== 'develop') return false;
  try {
    const info = wx.getDeviceInfo ? wx.getDeviceInfo() : wx.getSystemInfoSync();
    return info.platform === 'devtools';
  } catch (err) {
    return false;
  }
};

const getBackend = () => {
  if (!isDevTools()) return 'cloud';
  const v = wx.getStorageSync(BACKEND_KEY);
  return v === 'local' ? 'local' : 'cloud';
};

const setBackend = (value) => {
  if (!isDevTools()) return;
  wx.setStorageSync(BACKEND_KEY, value === 'local' ? 'local' : 'cloud');
};

const getDevOpenId = () => wx.getStorageSync(DEV_OPENID_KEY) || DEV_IDENTITIES[0].openId;
const setDevOpenId = (openId) => wx.setStorageSync(DEV_OPENID_KEY, openId);

module.exports = {
  CLOUD_ENV_ID,
  LOCAL_BASE_URL,
  DEV_IDENTITIES,
  isDevTools,
  getBackend,
  setBackend,
  getDevOpenId,
  setDevOpenId,
};
