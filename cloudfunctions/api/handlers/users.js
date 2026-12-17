// 登录、个人资料、团主申请、用户管理。
const {
  fail, MSG, newId, hasRole, isOwner, isAdmin, isGuide, isGuideExpired, roleLabel, displayName,
  assertActive, assertAdmin, text, isFileUrl, page, keywordWhere, andWhere, log,
} = require('../lib/core');
const { isValidPhone } = require('../lib/rules');

const emptyApplication = () => ({ status: 'none' });

/** 回给前端的用户资料（不含 openId）。 */
const toClient = (user, now) => ({
  id: user._id,
  nickname: user.nickname || '',
  phone: user.phone || '',
  avatarUrl: user.avatarUrl || '',
  payQrUrl: user.payQrUrl || '',
  contactName: user.contactName || '',
  contactPhone: user.contactPhone || '',
  displayName: displayName(user),
  roles: user.roles || [],
  roleLabel: roleLabel(user, now),
  status: user.status || 'active',
  disabledRemark: user.disabledRemark || '',
  isOwner: isOwner(user),
  isAdmin: isAdmin(user),
  isGuide: isGuide(user, now),
  isManager: isAdmin(user) || isGuide(user, now),
  guideExpired: isGuideExpired(user, now),
  guideExpiresAt: Number(user.guideExpiresAt) || 0,
  guideApplication: user.guideApplication || emptyApplication(),
  createdAt: user.createdAt,
});

/** 時間轉毫秒：相容舊版存的 Date 物件、匯出格式 {$date}、字串。 */
const toMs = (v) => {
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  if (v && typeof v === 'object' && v.$date) return Date.parse(v.$date) || 0;
  if (typeof v === 'string' && v) return Date.parse(v) || 0;
  return 0;
};

/** 舊版（重寫前）用戶資料補成新格式，只回傳需要補的欄位；不刪舊欄位。 */
const legacyPatch = (user) => {
  const patch = {};
  let roles = Array.isArray(user.roles) ? user.roles.slice() : [];
  if (user.role && !roles.includes(user.role)) roles.push(user.role);
  roles = roles.filter(r => ['customer', 'guide', 'admin', 'owner'].includes(r));
  if (!roles.includes('customer')) roles.unshift('customer');
  if (!Array.isArray(user.roles) || roles.length !== user.roles.length) patch.roles = roles;
  if (user.nickname === undefined) patch.nickname = String(user.displayName || user.name || '');
  if (user.status !== 'active' && user.status !== 'disabled') patch.status = 'active';
  ['createdAt', 'updatedAt'].forEach((k) => { if (typeof user[k] !== 'number') patch[k] = toMs(user[k]); });
  if (typeof user.guideExpiresAt !== 'number') patch.guideExpiresAt = toMs(user.roleExpiresAt || user.rolesExpireAt);
  if (!user.guideApplication) patch.guideApplication = emptyApplication();
  ['disabledRemark', 'contactName', 'contactPhone', 'avatarUrl', 'phone'].forEach((k) => {
    if (typeof user[k] !== 'string') patch[k] = '';
  });
  return patch;
};

const addRole = (roles, role) => (roles.includes(role) ? roles : [...roles, role]);
const removeRole = (roles, role) => roles.filter(r => r !== role);

/**
 * 静默登录：用 openId 找人，找不到就建一个客户帐号。
 * owner/admin 来自环境变数白名单；若没设 owner 白名单且全站还没有 owner，第一位登录者成为 owner。
 */
const login = async (ctx) => {
  const { db, openId, env, now } = ctx;
  if (!openId) fail('无法取得微信身份，请重新打开小程序');
  const at = now();
  const found = await db.find('users', { openId }, { limit: 1 });
  let user = found[0];
  if (user) {
    const patch = legacyPatch(user);
    if (Object.keys(patch).length) {
      await db.update('users', user._id, patch);
      user = { ...user, ...patch };
    }
  }

  let roles = user ? [...user.roles] : ['customer'];
  if (env.ownerOpenIds.includes(openId)) roles = addRole(roles, 'owner');
  if (env.adminOpenIds.includes(openId)) roles = addRole(roles, 'admin');
  if (env.guideOpenIds.includes(openId)) roles = addRole(roles, 'guide');
  if (!env.ownerOpenIds.length && !roles.includes('owner')) {
    const owners = await db.count('users', { roles: { $contains: 'owner' } });
    if (!owners) roles = addRole(roles, 'owner');
  }

  if (!user) {
    user = {
      _id: newId(),
      openId,
      nickname: '',
      phone: '',
      avatarUrl: '',
      contactName: '',
      contactPhone: '',
      roles,
      status: 'active',
      disabledRemark: '',
      guideExpiresAt: 0,
      guideApplication: emptyApplication(),
      createdAt: at,
      updatedAt: at,
    };
    await db.add('users', user);
  } else if (roles.length !== user.roles.length) {
    await db.update('users', user._id, { roles, updatedAt: at });
    user = { ...user, roles };
  }
  return toClient(user, at);
};

const updateMe = async (ctx, data) => {
  const { db, user, now } = ctx;
  assertActive(user);
  const nickname = text(data.nickname, { label: '昵称', max: 20 });
  const phone = text(data.phone, { label: '手机号', max: 11 });
  if (phone && !isValidPhone(phone)) fail('手机号格式不正确');
  const avatarUrl = String(data.avatarUrl || '');
  if (avatarUrl && !isFileUrl(avatarUrl)) fail('头像上传未完成，请重新选择');
  const patch = { nickname, phone, avatarUrl, updatedAt: now() };
  await db.update('users', user._id, patch);
  return toClient({ ...user, ...patch }, now());
};

/** 团主收款码：选图上传后立即存（不必再按保存）；传空字串＝移除。 */
const setPayQr = async (ctx, data) => {
  const { db, user, now } = ctx;
  assertActive(user);
  const payQrUrl = String(data.payQrUrl || '');
  if (payQrUrl && !isFileUrl(payQrUrl)) fail('收款码上传未完成，请重新选择');
  const patch = { payQrUrl, updatedAt: now() };
  await db.update('users', user._id, patch);
  return toClient({ ...user, ...patch }, now());
};

/** 客户申请成为团主：只写 guideApplication，帐号状态与客户功能完全不动。 */
const applyGuide = async (ctx, data) => {
  const { db, user, now } = ctx;
  assertActive(user);
  if (hasRole(user, 'guide')) fail('你已经是团主');
  const app = user.guideApplication || emptyApplication();
  if (app.status === 'pending') fail('申请审核中，请耐心等待');
  const realName = text(data.realName, { label: '真实姓名', max: 20, required: true });
  const phone = text(data.phone, { label: '手机号', max: 11, required: true });
  if (!isValidPhone(phone)) fail('手机号格式不正确');
  const note = text(data.note, { label: '申请说明', max: 200 });
  const at = now();
  const guideApplication = { status: 'pending', realName, phone, note, submittedAt: at };
  await db.update('users', user._id, { guideApplication, updatedAt: at });
  await log(ctx, { action: '申请成为团主', targetType: '用户', targetId: user._id, summary: realName });
  return toClient({ ...user, guideApplication }, at);
};

/* ── 用户管理（管理员） ─────────────────────────────── */

const canActOn = (actor, target) => {
  if (!target) return false;
  if (isOwner(target)) return false;
  if (actor._id === target._id) return false;
  if (hasRole(target, 'admin') && !isOwner(actor)) return false;
  return true;
};

const loadTarget = async (ctx, userId) => {
  const { db, user } = ctx;
  assertAdmin(user);
  const target = await db.get('users', String(userId || ''));
  if (!target) fail(MSG.notFound);
  if (!canActOn(user, target)) fail(isOwner(target) ? '不能变更拥有者' : MSG.denied);
  return target;
};

const expiresOf = (value, now) => {
  const v = Number(value) || 0;
  if (v && v <= now) fail('期限必须晚于现在');
  return v;
};

const listUsers = async (ctx, data) => {
  const { db, user, now } = ctx;
  assertAdmin(user);
  const where = andWhere(
    data.tab === 'pending' ? { 'guideApplication.status': 'pending' } : null,
    keywordWhere(data.keyword, ['nickname', 'phone', 'guideApplication.realName', 'contactName']),
  );
  const res = await page(db, 'users', Object.keys(where).length ? where : {}, data, ['updatedAt', 'desc']);
  const at = now();
  return {
    hasMore: res.hasMore,
    list: res.list.map(u => ({ ...toClient(u, at), canManage: canActOn(user, u) })),
  };
};

const reviewGuide = async (ctx, data) => {
  const { db, user, now } = ctx;
  const target = await loadTarget(ctx, data.userId);
  const app = target.guideApplication || emptyApplication();
  if (app.status !== 'pending') fail('这笔申请已处理过');
  const at = now();
  let patch;
  if (data.approve) {
    patch = {
      roles: addRole(target.roles, 'guide'),
      guideExpiresAt: expiresOf(data.expiresAt, at),
      guideApplication: { ...app, status: 'approved', reviewedAt: at, reviewedBy: displayName(user), remark: '' },
    };
  } else {
    const remark = text(data.remark, { label: '拒绝原因', max: 100, required: true });
    patch = { guideApplication: { ...app, status: 'rejected', reviewedAt: at, reviewedBy: displayName(user), remark } };
  }
  await db.update('users', target._id, { ...patch, updatedAt: at });
  await log(ctx, {
    action: data.approve ? '通过团主申请' : '拒绝团主申请',
    targetType: '用户',
    targetId: target._id,
    summary: app.realName + (data.approve ? '' : `：${patch.guideApplication.remark}`),
  });
  return toClient({ ...target, ...patch }, at);
};

const setGuide = async (ctx, data) => {
  const { db, user, now } = ctx;
  const target = await loadTarget(ctx, data.userId);
  const at = now();
  const app = target.guideApplication || emptyApplication();
  const patch = data.enabled
    ? {
      roles: addRole(target.roles, 'guide'),
      guideExpiresAt: expiresOf(data.expiresAt, at),
      guideApplication: app.status === 'pending'
        ? { ...app, status: 'approved', reviewedAt: at, reviewedBy: displayName(user), remark: '' }
        : app,
    }
    : { roles: removeRole(target.roles, 'guide'), guideExpiresAt: 0 };
  await db.update('users', target._id, { ...patch, updatedAt: at });
  await log(ctx, {
    action: data.enabled ? '设定团主资格' : '收回团主资格',
    targetType: '用户',
    targetId: target._id,
    summary: displayName(target),
  });
  return toClient({ ...target, ...patch }, at);
};

const setStatus = async (ctx, data) => {
  const { db, now } = ctx;
  const target = await loadTarget(ctx, data.userId);
  const at = now();
  const patch = data.disabled
    ? { status: 'disabled', disabledRemark: text(data.remark, { label: '停用原因', max: 100, required: true }) }
    : { status: 'active', disabledRemark: '' };
  await db.update('users', target._id, { ...patch, updatedAt: at });
  await log(ctx, {
    action: data.disabled ? '停用用户' : '恢复用户',
    targetType: '用户',
    targetId: target._id,
    summary: displayName(target) + (data.disabled ? `：${patch.disabledRemark}` : ''),
  });
  return toClient({ ...target, ...patch }, at);
};

const setAdmin = async (ctx, data) => {
  const { db, user, now } = ctx;
  assertActive(user);
  if (!isOwner(user)) fail('只有拥有者可以指派管理员');
  const target = await loadTarget(ctx, data.userId);
  const at = now();
  const roles = data.enabled ? addRole(target.roles, 'admin') : removeRole(target.roles, 'admin');
  await db.update('users', target._id, { roles, updatedAt: at });
  await log(ctx, {
    action: data.enabled ? '指派管理员' : '撤销管理员',
    targetType: '用户',
    targetId: target._id,
    summary: displayName(target),
  });
  return toClient({ ...target, roles }, at);
};

module.exports = {
  toClient,
  actions: {
    'auth.login': login,
    'me.update': updateMe,
    'me.setPayQr': setPayQr,
    'guide.apply': applyGuide,
    'users.list': listUsers,
    'users.review': reviewGuide,
    'users.setGuide': setGuide,
    'users.setStatus': setStatus,
    'users.setAdmin': setAdmin,
  },
};
