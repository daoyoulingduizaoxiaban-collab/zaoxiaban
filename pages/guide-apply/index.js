// 申请成为团主：申请期间客户功能照常（规格 R2.6）。
const api = require('../../utils/api');
const ui = require('../../utils/ui');
const { boot } = require('../../utils/page');
const { isValidPhone } = require('../../utils/rules');
const { dateTime } = require('../../utils/format');

const ADMIN_QR = '/static/account/ivy.jpeg';

Page({
  data: {
    state: 'loading',
    stateText: '',
    app: { status: 'none' },
    isGuide: false,
    form: { realName: '', phone: '', note: '' },
    submitting: false,
    adminQr: ADMIN_QR,
  },

  async onLoad() {
    const user = await boot(this);
    if (!user) return;
    this.apply(user);
  },

  apply(user) {
    const app = user.guideApplication || { status: 'none' };
    this.setData({
      state: 'ready',
      isGuide: user.roles.includes('guide'),
      app: { ...app, submittedText: dateTime(app.submittedAt) },
      form: {
        realName: app.realName || user.contactName || '',
        phone: app.phone || user.phone || user.contactPhone || '',
        note: app.note || '',
      },
    });
  },

  onRetry() { this.onLoad(); },

  onInput(e) { this.setData({ [`form.${e.currentTarget.dataset.key}`]: e.detail.value }); },

  async onSubmit() {
    if (this.data.submitting) return;
    const { form } = this.data;
    if (!form.realName.trim()) return ui.fail('请填写真实姓名');
    if (!isValidPhone(form.phone)) return ui.fail('请填写正确的手机号');
    this.setData({ submitting: true });
    const res = await api.call('guide.apply', form);
    this.setData({ submitting: false });
    if (!res.ok) return ui.fail(res.error);
    getApp().setUser(res.data);
    ui.ok('submit');
    this.apply(res.data);
  },

  onPreviewQr() { wx.previewImage({ urls: [ADMIN_QR] }); },
});
