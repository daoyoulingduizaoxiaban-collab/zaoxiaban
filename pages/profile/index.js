// 个人资料：昵称、头像、手机，都是选填；团主另可上传收款码。
const api = require('../../utils/api');
const ui = require('../../utils/ui');
const { boot } = require('../../utils/page');
const { isValidPhone } = require('../../utils/rules');

Page({
  data: {
    state: 'loading', stateText: '', isManager: false, form: {
      nickname: '', phone: '', avatarUrl: '', payQrUrl: '',
    }, saving: false,
  },

  async onLoad() {
    const user = await boot(this);
    if (!user) return;
    this.setData({
      state: 'ready',
      isManager: Boolean(user.isManager),
      form: {
        nickname: user.nickname, phone: user.phone, avatarUrl: user.avatarUrl, payQrUrl: user.payQrUrl || '',
      },
    });
  },

  onRetry() { this.onLoad(); },

  onInput(e) { this.setData({ [`form.${e.currentTarget.dataset.key}`]: e.detail.value }); },

  async onChooseAvatar(e) {
    const temp = e.detail.avatarUrl;
    if (!temp) return;
    try {
      wx.showLoading({ title: '上传中', mask: true });
      const url = await api.uploadImage(temp, 'avatars');
      this.setData({ 'form.avatarUrl': url });
    } catch (err) {
      ui.fail(err.message);
    } finally {
      wx.hideLoading();
    }
  },

  async onChooseQr() {
    let url;
    try {
      // 收款码用原图，压缩后可能扫不出来
      [url] = await api.chooseAndUpload(1, 'payqr', 'original');
    } catch (err) {
      ui.fail(err.message);
      return;
    }
    if (url) this.savePayQr(url, 'save');
  },

  async onClearQr() {
    if (await ui.confirm('移除后客户看不到你的收款码。')) this.savePayQr('', 'remove');
  },

  /** 收款码选完就存，不必再按下方「保存」。 */
  async savePayQr(url, kind) {
    wx.showLoading({ title: '保存中', mask: true });
    const res = await api.call('me.setPayQr', { payQrUrl: url });
    wx.hideLoading();
    if (!res.ok) return ui.fail(res.error);
    getApp().setUser(res.data);
    this.setData({ 'form.payQrUrl': res.data.payQrUrl });
    return ui.ok(kind);
  },

  onPreviewQr() {
    const url = this.data.form.payQrUrl;
    if (url) wx.previewImage({ urls: [url], current: url });
  },

  async onSave() {
    if (this.data.saving) return;
    const { form } = this.data;
    if (form.phone && !isValidPhone(form.phone)) return ui.fail('手机号只能填数字');
    this.setData({ saving: true });
    const { nickname, phone, avatarUrl } = form;
    const res = await api.call('me.update', { nickname, phone, avatarUrl });
    this.setData({ saving: false });
    if (!res.ok) return ui.fail(res.error);
    getApp().setUser(res.data);
    ui.ok('save');
    setTimeout(() => wx.navigateBack(), 600);
  },
});
