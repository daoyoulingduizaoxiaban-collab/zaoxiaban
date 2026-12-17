// 前后端共用的业务规则（计价、商品校验、手机号格式）。
// 本档是权威版本；小程序端 utils/rules.js 必须与本档逐字相同（npm test 会检查）。
// 金额一律以「分」为单位的整数存储与计算。

// 手机号：OWNER 2026-12-17 决定不卡格式，只要是数字（1–20 位）
const PHONE_RE = /^\d{1,20}$/;

const isValidPhone = value => PHONE_RE.test(String(value || '').trim());

/** 元（字符串或数字，最多两位小数）→ 分；不合法回 NaN。 */
const yuanToFen = (value) => {
  const text = String(value == null ? '' : value).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return NaN;
  return Math.round(Number(text) * 100);
};

/** 分 → 显示用的元字符串（去掉多余的 0）。 */
const fenToYuan = (fen) => {
  const n = Number(fen) || 0;
  const text = (n / 100).toFixed(2);
  return text.replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
};

/**
 * 校验单件商品的价格档。tiers: [{ qty, total }]，total 单位为分。
 * 规则：至少一档；第一档 qty=1；qty 与 total 都逐档递增；qty 为正整数；total 为正整数（分）。
 * 回传错误文案，通过回空字符串。
 */
const getTiersError = (tiers) => {
  if (!Array.isArray(tiers) || !tiers.length) return '每件商品至少要有一个价格';
  for (let i = 0; i < tiers.length; i += 1) {
    const { qty, total } = tiers[i] || {};
    if (!Number.isInteger(qty) || qty < 1) return '数量必须是正整数';
    if (!Number.isInteger(total) || total < 1) return '价格必须大于 0';
    if (i === 0 && qty !== 1) return '第一档的数量必须是 1';
    if (i > 0) {
      if (qty <= tiers[i - 1].qty) return '各档数量要由少到多';
      if (total <= tiers[i - 1].total) return '各档价格要由低到高';
    }
  }
  if (tiers.length > 5) return '每件商品最多 5 个价格档';
  return '';
};

/**
 * 买 quantity 件的最低总价（分）：各档可任意次数组合，凑满 quantity 件取最便宜。
 * 无法凑满回 null（第一档 qty=1 时一定凑得满）。
 */
const bestPrice = (tiers, quantity) => {
  const count = Number(quantity);
  if (!Number.isInteger(count) || count < 0) return null;
  if (count === 0) return 0;
  const dp = new Array(count + 1).fill(Infinity);
  dp[0] = 0;
  for (let q = 1; q <= count; q += 1) {
    for (let i = 0; i < tiers.length; i += 1) {
      const t = tiers[i];
      if (t.qty <= q && dp[q - t.qty] + t.total < dp[q]) dp[q] = dp[q - t.qty] + t.total;
    }
  }
  return Number.isFinite(dp[count]) ? dp[count] : null;
};

/** 价格档显示文字，如「1件 ¥100 · 6件 ¥500」。 */
const tiersText = tiers => (tiers || [])
  .map(t => `${t.qty}件 ¥${fenToYuan(t.total)}`)
  .join(' · ');

const MAX_QTY_PER_ITEM = 9999;

module.exports = {
  PHONE_RE,
  MAX_QTY_PER_ITEM,
  isValidPhone,
  yuanToFen,
  fenToYuan,
  getTiersError,
  bestPrice,
  tiersText,
};
