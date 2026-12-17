// 云函数入口：唯一的后端。身分一律取平台给的 OPENID，不信前端传入。
const cloud = require('wx-server-sdk');
const { handle, envFrom } = require('./app');
const { createCloudDb } = require('./lib/cloudDb');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = createCloudDb(cloud);
const env = envFrom(process.env);

// 生成团单小程序码；未发布正式版时依序退回体验版、开发版。
const makeQr = async (scene, page) => {
  let lastError;
  for (const envVersion of ['release', 'trial', 'develop']) {
    try {
      const res = await cloud.openapi.wxacode.getUnlimited({
        scene, page, checkPath: false, envVersion, width: 430,
      });
      const upload = await cloud.uploadFile({ cloudPath: `group-qr/${scene}.png`, fileContent: res.buffer });
      return upload.fileID;
    } catch (err) {
      lastError = err;
    }
  }
  console.error('[makeQr]', lastError);
  throw new Error('小程序码生成失败');
};

exports.main = async (event = {}) => {
  const { OPENID } = cloud.getWXContext();
  return handle({
    openId: OPENID, action: event.action, data: event.data, db, env, makeQr, dev: event.dev === true,
  });
};
