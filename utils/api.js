// 唯一的后端呼叫入口：云端走 wx.cloud.callFunction('api')，本地走 wx.request 到 local-server。
const config = require('./config');

const NETWORK_ERROR = '网络不稳定，请稍后重试';

const callLocal = (action, data) => new Promise((resolve) => {
  wx.request({
    url: `${config.LOCAL_BASE_URL}/api`,
    method: 'POST',
    data: { action, data },
    header: { 'x-dev-openid': config.getDevOpenId() },
    success: res => resolve(res.data || { ok: false, error: NETWORK_ERROR }),
    fail: () => resolve(null),
  });
});

let fellBack = false;
/** 本机后端没开时自动切回云端，不让人卡在「连不上」。 */
const fallBackToCloud = () => {
  config.setBackend('cloud');
  if (!fellBack) {
    fellBack = true;
    wx.showToast({ title: '本地后端未启动，已切回云端', icon: 'none' });
  }
};

const callCloud = (action, data) => wx.cloud.callFunction({ name: 'api', data: { action, data, dev: config.isDevTools() } })
  .then((res) => {
    const r = res.result || { ok: false, error: NETWORK_ERROR };
    if (r.debug) console.error('[api]', action, r.debug);
    return r;
  })
  .catch((err) => {
    console.error('[api]', action, err);
    // 开发者工具里显示真正原因（例如云函数没部署），正式版仍只显示通用提示
    const detail = config.isDevTools() && err && (err.errMsg || err.message);
    return { ok: false, error: detail ? `云函数呼叫失败：${String(detail).slice(0, 120)}` : NETWORK_ERROR };
  });

/** 回传 { ok, data, error }，不抛错。 */
const call = async (action, data = {}) => {
  if (config.getBackend() === 'local') {
    const res = await callLocal(action, data);
    if (res) return res;
    fallBackToCloud();
  }
  return callCloud(action, data);
};

const extOf = (path) => {
  const m = /\.[a-z0-9]+$/i.exec(path || '');
  return m ? m[0].toLowerCase() : '.jpg';
};

/** 上传一张图片，回传可长期使用的网址（cloud:// 或本地 http://）。失败抛错。 */
const uploadImage = (tempPath, folder) => {
  if (config.getBackend() === 'local') {
    return new Promise((resolve, reject) => {
      wx.uploadFile({
        url: `${config.LOCAL_BASE_URL}/upload`,
        filePath: tempPath,
        name: 'file',
        success: (res) => {
          let body = {};
          try { body = JSON.parse(res.data); } catch (e) { /* 留空 */ }
          if (body.ok) resolve(body.url); else reject(new Error(body.error || '图片上传失败'));
        },
        fail: () => reject(new Error('图片上传失败')),
      });
    });
  }
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${extOf(tempPath)}`;
  return wx.cloud.uploadFile({ cloudPath: `${folder}/${name}`, filePath: tempPath })
    .then(res => res.fileID)
    .catch((err) => { throw new Error(`图片上传失败：${report(`uploadFile:${folder}`, err)}`); });
};

/** 前端出错时回报后端（写进操作记录「前端错误」），手机上的问题才查得到原因。回报失败不影响使用。 */
const report = (where, err) => {
  const errMsg = String((err && (err.errMsg || err.message)) || err || '').slice(0, 150);
  call('diag.report', { where, errMsg }).catch(() => {});
  return errMsg;
};

/** 把微信给的错误转成看得懂的说明。 */
const pickError = (errMsg) => {
  if (/privacy|112/.test(errMsg)) return '小程序还没设定隐私保护指引，暂时不能选照片，请联系管理员';
  if (/auth deny|authorize/.test(errMsg)) return '没有相册权限，请到微信设置里允许访问照片';
  return `无法选择图片：${errMsg}`;
};

/** 选图并上传，回传网址阵列。使用者取消回空阵列；其他失败抛出看得懂的原因。 */
const chooseAndUpload = async (count, folder, sizeType = 'compressed') => {
  if (count <= 0) return [];
  let picked;
  try {
    picked = await wx.chooseMedia({ count, mediaType: ['image'], sizeType: [sizeType] });
  } catch (err) {
    const errMsg = String((err && err.errMsg) || err || '');
    if (/cancel/.test(errMsg)) return [];
    report(`chooseMedia:${folder}`, err);
    throw new Error(pickError(errMsg));
  }
  wx.showLoading({ title: '上传中', mask: true });
  try {
    const urls = [];
    for (const f of picked.tempFiles) urls.push(await uploadImage(f.tempFilePath, folder));
    return urls;
  } finally {
    wx.hideLoading();
  }
};

module.exports = {
  call, uploadImage, chooseAndUpload, report,
};
