// 后端共用：错误、身份判定、分页、操作记录。所有权限判断只在后端这一份。

const crypto = require('crypto');

class AppError extends Error {}
const fail = (message) => { throw new AppError(message); };

const PAGE_SIZE = 20;

const MSG = {
  denied: '权限不足',
  disabled: '账号已停用，请联系管理员',
  guideExpired: '团主资格已到期，请联系管理员续期',
  notFound: '资料不存在或已删除',
};

const newId = () => crypto.randomBytes(12).toString('hex');
const newShareToken = () => crypto.randomBytes(16).toString('hex');

const hasRole = (user, role) => Boolean(user && Array.isArray(user.roles) && user.roles.includes(role));
const isOwner = user => hasRole(user, 'owner');
const isAdmin = user => hasRole(user, 'owner') || hasRole(user, 'admin');
const isGuideExpired = (user, now) => hasRole(user, 'guide')
  && Number(user.guideExpiresAt) > 0 && Number(user.guideExpiresAt) <= now;
/** 有效团主：有 guide 角色且未过期。 */
const isGuide = (user, now) => hasRole(user, 'guide') && !isGuideExpired(user, now);
/** 能用团主功能（开团、管订单）：有效团主或管理员。 */
const isManager = (user, now) => isAdmin(user) || isGuide(user, now);

const assertActive = (user) => {
  if (!user) fail('请重新打开小程序');
  if (user.status === 'disabled') fail(MSG.disabled);
};

const assertManager = (user, now) => {
  assertActive(user);
  if (isManager(user, now)) return;
  if (isGuideExpired(user, now)) fail(MSG.guideExpired);
  fail(MSG.denied);
};

const assertAdmin = (user) => {
  assertActive(user);
  if (!isAdmin(user)) fail(MSG.denied);
};

const canManageGroup = (user, group, now) => Boolean(group)
  && (isAdmin(user) || (isGuide(user, now) && group.ownerId === user._id));

const roleLabel = (user, now) => {
  if (isOwner(user)) return '拥有者';
  if (isAdmin(user)) return '管理员';
  if (isGuide(user, now)) return '团主';
  return '客户';
};

const displayName = user => (user && (
  (user.guideApplication && user.guideApplication.status === 'approved' && user.guideApplication.realName)
  || user.nickname || user.contactName)) || '微信用户';

/** 文字栏位：去头尾空白并检查长度。 */
const text = (value, { label, max, required = false }) => {
  const v = String(value == null ? '' : value).trim();
  if (required && !v) fail(`请填写${label}`);
  if (v.length > max) fail(`${label}不能超过 ${max} 字`);
  return v;
};

const isFileUrl = v => typeof v === 'string' && /^(cloud:\/\/|https?:\/\/)\S+$/.test(v);

const images = (value, max, label) => {
  const list = Array.isArray(value) ? value : [];
  if (list.length > max) fail(`${label}最多 ${max} 张`);
  list.forEach((url) => { if (!isFileUrl(url)) fail(`${label}上传未完成，请重新选择`); });
  return list;
};

const toInt = v => (typeof v === 'number' ? v : Number(v));

const skipOf = data => Math.max(0, Math.floor(Number((data && data.skip) || 0)) || 0);

/** 分页查询：回传 { list, hasMore }。多取一笔判断还有没有下一页，不设静默上限。 */
const page = async (db, coll, where, data, orderBy = ['createdAt', 'desc']) => {
  const skip = skipOf(data);
  const rows = await db.find(coll, where, { orderBy, skip, limit: PAGE_SIZE + 1 });
  return { list: rows.slice(0, PAGE_SIZE), hasMore: rows.length > PAGE_SIZE };
};

/** 模糊搜索条件：任一栏位包含 keyword。 */
const keywordWhere = (keyword, fields) => {
  const k = String(keyword || '').trim();
  if (!k) return null;
  return { $or: fields.map(f => ({ [f]: { $regex: k } })) };
};

const andWhere = (...parts) => {
  const list = parts.filter(Boolean);
  if (!list.length) return {};
  return list.length === 1 ? list[0] : { $and: list };
};

/** 写操作记录：只追加。visibleTo 决定谁看得到（管理员看全部）。 */
const log = async (ctx, { action, targetType, targetId, summary, visibleTo = [] }) => {
  const { db, user, now } = ctx;
  const at = now();
  await db.add('logs', {
    _id: newId(),
    at,
    actorId: user._id,
    actorName: displayName(user),
    actorRole: roleLabel(user, at),
    action,
    targetType,
    targetId,
    summary: String(summary || '').slice(0, 200),
    visibleTo: Array.from(new Set([user._id, ...visibleTo].filter(Boolean))),
  });
};

module.exports = {
  AppError,
  fail,
  MSG,
  PAGE_SIZE,
  newId,
  newShareToken,
  hasRole,
  isOwner,
  isAdmin,
  isGuide,
  isGuideExpired,
  isManager,
  assertActive,
  assertManager,
  assertAdmin,
  canManageGroup,
  roleLabel,
  displayName,
  text,
  isFileUrl,
  images,
  toInt,
  page,
  keywordWhere,
  andWhere,
  log,
};
