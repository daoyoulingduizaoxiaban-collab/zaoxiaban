// 显示用的格式化：时间、金额、状态。
const { fenToYuan } = require('./rules');

const pad = n => String(n).padStart(2, '0');

const dateTime = (ms) => {
  if (!ms) return '';
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const date = ms => dateTime(ms).slice(0, 10);

/** 'YYYY-MM-DD' + 'HH:mm' → 毫秒。用数字建构，避开 iOS 不认 'YYYY-MM-DD HH:mm' 的问题。 */
const toMs = (dateText, timeText) => {
  const [y, mo, d] = String(dateText || '').split('-').map(Number);
  const [h, mi] = String(timeText || '00:00').split(':').map(Number);
  if (!y || !mo || !d) return 0;
  return new Date(y, mo - 1, d, h || 0, mi || 0).getTime();
};

const money = fen => `¥${fenToYuan(fen)}`;

const ORDER_STATUS = {
  unpaid: { text: '待付款', tone: 'warn' },
  declared: { text: '待确认', tone: 'info' },
  paid: { text: '已收款', tone: 'ok' },
  cancelled: { text: '已取消', tone: 'mute' },
};

const GROUP_STATUS = {
  open: { text: '收单中', tone: 'ok' },
  closed: { text: '已停止收单', tone: 'mute' },
};

/** 订单列表卡片用的精简资料（全站只有这一份）。 */
const orderCard = o => ({
  id: o.id,
  no: o.no,
  groupTitle: o.groupTitle,
  groupDeleted: o.groupDeleted,
  customerName: o.customerName,
  proxy: o.proxy,
  itemsText: o.items.map(it => `${it.title}×${it.qty}`).join('，'),
  totalText: money(o.total),
  statusText: ORDER_STATUS[o.status].text,
  tone: ORDER_STATUS[o.status].tone,
  timeText: dateTime(o.createdAt),
  ownerNote: o.ownerNote || '',
});

module.exports = {
  dateTime, date, toMs, money, fenToYuan, ORDER_STATUS, GROUP_STATUS, orderCard,
};
