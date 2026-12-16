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
    fail: () => resolve({ ok: false, error: '连不上本地后端，请先执行 npm run local' }),
  });
});

const callCloud = (action, data) => wx.cloud.callFunction({ name: 'api', data: { action, data } })
  .then(res => res.result || { ok: false, error: NETWORK_ERROR })
  .catch((err) => {
    console.error('[api]', action, err);
    return { ok: false, error: NETWORK_ERROR };
  });

/** 回传 { ok, data, error }，不抛错。 */
const call = (action, data = {}) => (config.getBackend() === 'local' ? callLocal(action, data) : callCloud(action, data));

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
    .catch(() => { throw new Error('图片上传失败'); });
};

/** 选图并上传，回传网址阵列。使用者取消回空阵列。 */
const chooseAndUpload = async (count, folder) => {
  if (count <= 0) return [];
  let picked;
  try {
    picked = await wx.chooseMedia({ count, mediaType: ['image'], sizeType: ['compressed'] });
  } catch (err) {
    return [];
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

module.exports = { call, uploadImage, chooseAndUpload };
