// 用户管理（管理员）：待审核的团主申请 + 全部用户（改团主资格、期限、停用、管理员）。
const api = require('../../utils/api');
const ui = require('../../utils/ui');
const { boot, loadList } = require('../../utils/page');
const { date, dateTime, toMs } = require('../../utils/format');

const APP_TEXT = {
  pending: '申请中', approved: '', rejected: '申请未通过', none: '',
};

const toCard = u => ({
  ...u,
  statusText: u.status === 'disabled' ? '已停用' : '',
  appText: APP_TEXT[u.guideApplication.status] || '',
  expiresText: u.roles.includes('guide') ? (u.guideExpiresAt ? `团主期限 ${date(u.guideExpiresAt)}${u.guideExpired ? '（已到期）' : ''}` : '团主不限期') : '',
  submittedText: dateTime(u.guideApplication.submittedAt),
  hasGuide: u.roles.includes('guide'),
  hasAdmin: u.roles.includes('admin'),
});

Page({
  data: {
    state: 'loading',
    stateText: '',
    user: null,
    tab: 'pending',
    keyword: '',
    list: [],
    hasMore: true,
    loadingMore: false,
    today: date(Date.now()),
  },

  async onLoad() {
    if (!(await boot(this, 'admin'))) return;
    this.reload();
  },

  opts() {
    return {
      action: 'users.list',
      data: { tab: this.data.tab, keyword: this.data.keyword },
      map: toCard,
      emptyText: this.data.tab === 'pending' ? '没有待审核的申请' : '没有符合条件的用户',
    };
  },

  reload() { return loadList(this, this.opts(), true); },

  onRetry() {
    if (!this.data.user) this.onLoad();
    else this.reload();
  },

  onTab(e) {
    const { tab } = e.currentTarget.dataset;
    if (tab === this.data.tab) return;
    this.setData({ tab, list: [], state: 'loading' });
    this.reload();
  },

  onKeyword(e) { this.setData({ keyword: e.detail.value }); },
  onSearch() {
    this.setData({ list: [], state: 'loading' });
    this.reload();
  },

  async onPullDownRefresh() {
    await this.reload();
    wx.stopPullDownRefresh();
  },

  onReachBottom() { loadList(this, this.opts(), false); },

  /** 执行一个管理动作，成功后就地更新该卡片。 */
  async act(index, action, data, confirmText) {
    if (confirmText && !(await ui.confirm(confirmText))) return;
    const u = this.data.list[index];
    const res = await ui.withLoading(() => api.call(action, { userId: u.id, ...data }));
    if (!res.ok) return ui.fail(res.error);
    ui.ok('update');
    const card = { ...toCard(res.data), canManage: u.canManage };
    if (this.data.tab === 'pending' && card.guideApplication.status !== 'pending') {
      const list = this.data.list.slice();
      list.splice(index, 1);
      this.setData({ list, state: list.length ? 'ready' : 'empty', stateText: '没有待审核的申请' });
    } else {
      this.setData({ [`list[${index}]`]: card });
    }
  },

  onApprove(e) {
    const { i } = e.currentTarget.dataset;
    return this.act(i, 'users.review', { approve: true }, `通过「${this.data.list[i].guideApplication.realName}」的团主申请？`);
  },

  async onReject(e) {
    const { i } = e.currentTarget.dataset;
    const remark = await ui.prompt('拒绝申请', '请写原因，申请人会看到');
    if (remark === null) return;
    if (!remark) return ui.fail('请填写拒绝原因');
    return this.act(i, 'users.review', { approve: false, remark });
  },

  onMore(e) {
    const { i } = e.currentTarget.dataset;
    const u = this.data.list[i];
    const items = [];
    items.push(u.hasGuide ? ['收回团主资格', () => this.act(i, 'users.setGuide', { enabled: false }, `收回「${u.displayName}」的团主资格？客户功能不受影响。`)]
      : ['授予团主资格', () => this.act(i, 'users.setGuide', { enabled: true }, `把「${u.displayName}」设为团主（不限期）？`)]);
    if (u.hasGuide && u.guideExpiresAt) items.push(['改为不限期', () => this.act(i, 'users.setGuide', { enabled: true, expiresAt: 0 })]);
    items.push(u.status === 'disabled' ? ['恢复账号', () => this.act(i, 'users.setStatus', { disabled: false }, `恢复「${u.displayName}」的账号？`)]
      : ['停用账号', async () => {
        const remark = await ui.prompt('停用账号', '请写停用原因');
        if (remark === null) return;
        if (!remark) { ui.fail('请填写停用原因'); return; }
        this.act(i, 'users.setStatus', { disabled: true, remark });
      }]);
    if (this.data.user.isOwner) {
      items.push(u.hasAdmin ? ['撤销管理员', () => this.act(i, 'users.setAdmin', { enabled: false }, `撤销「${u.displayName}」的管理员？`)]
        : ['指派为管理员', () => this.act(i, 'users.setAdmin', { enabled: true }, `把「${u.displayName}」指派为管理员？管理员可以审核与停用用户。`)]);
    }
    wx.showActionSheet({
      itemList: items.map(x => x[0]),
      success: res => items[res.tapIndex][1](),
    });
  },

  onExpire(e) {
    const { i } = e.currentTarget.dataset;
    const expiresAt = toMs(e.detail.value, '23:59');
    this.act(i, 'users.setGuide', { enabled: true, expiresAt }, `团主期限设到 ${e.detail.value} 当天结束？`);
  },
});
