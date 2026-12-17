// 业务入口：云端（index.js）与本地服务（local-server）共用这一份。
// handle 只依赖传进来的 db 介面，不碰 wx-server-sdk，所以可以在 Node 直接跑测试。
const { AppError } = require('./lib/core');

const ACTIONS = {
  ...require('./handlers/users').actions,
  ...require('./handlers/groups').actions,
  ...require('./handlers/orders').actions,
  ...require('./handlers/logs').actions,
};

const parseList = value => String(value || '').split(',').map(s => s.trim()).filter(Boolean);

/** 从环境变数读白名单。guideOpenIds 只给本地测试用，云端 index.js 不传。 */
const envFrom = (source = {}, { allowGuideList = false } = {}) => ({
  ownerOpenIds: parseList(source.OWNER_OPENIDS),
  adminOpenIds: parseList(source.ADMIN_OPENIDS),
  guideOpenIds: allowGuideList ? parseList(source.GUIDE_OPENIDS) : [],
});

/**
 * @param {object} opts
 * @param {string} opts.openId  微信 OpenID（云端由平台提供，不信前端）
 * @param {string} opts.action
 * @param {object} opts.data
 * @param {object} opts.db      资料库介面（见 local-server/memoryDb.js）
 * @param {object} opts.env     envFrom() 的结果
 * @param {Function} [opts.now]
 * @param {Function} [opts.makeQr] (scene, page) => fileID；本地没有
 */
const handle = async ({ openId, action, data, db, env, now = Date.now, makeQr, dev = false }) => {
  const fn = ACTIONS[action];
  if (!fn) return { ok: false, error: '操作不存在' };
  const t0 = Date.now();
  // 开发者工具送来 dev 时附上伺服器端耗时（毫秒），用来区分网络慢还是后端慢
  const timed = res => (dev ? { ...res, ms: Date.now() - t0 } : res);
  try {
    const ctx = { openId, db, env, now, makeQr };
    if (action !== 'auth.login') {
      const found = openId ? await db.find('users', { openId }, { limit: 1 }) : [];
      ctx.user = found[0] || null;
      if (!ctx.user) return timed({ ok: false, error: '请重新打开小程序', relogin: true });
    }
    const result = await fn(ctx, data || {});
    return timed({ ok: true, data: result });
  } catch (err) {
    if (err instanceof AppError) return timed({ ok: false, error: err.message });
    console.error('[api]', action, err);
    const res = { ok: false, error: '系统繁忙，请稍后重试' };
    // 开发者工具送来 dev 才附上真正原因，方便查错；正式版不附
    if (dev) res.debug = String((err && (err.errMsg || err.message)) || err).slice(0, 300);
    return timed(res);
  }
};

module.exports = { handle, envFrom, ACTIONS };
