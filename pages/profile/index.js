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
    try {
      // 收款码用原图，压缩后可能扫不出来
      const [url] = await api.chooseAndUpload(1, 'payqr', 'original');
      if (url) this.setData({ 'form.payQrUrl': url });
    } catch (err) {
      ui.fail(err.message);
    }
  },

  async onClearQr() {
    if (await ui.confirm('移除后客户看不到你的收款码，保存后生效。')) this.setData({ 'form.payQrUrl': '' });
  },

  onPreviewQr() {
    const url = this.data.form.payQrUrl;
    if (url) wx.previewImage({ urls: [url], current: url });
  },

  async onSave() {
    if (this.data.saving) return;
    const { form } = this.data;
    if (form.phone && !isValidPhone(form.phone)) return ui.fail('手机号格式不正确');
    this.setData({ saving: true });
    const res = await api.call('me.update', form);
    this.setData({ saving: false });
    if (!res.ok) return ui.fail(res.error);
    getApp().setUser(res.data);
    ui.ok('save');
    setTimeout(() => wx.navigateBack(), 600);
  },
});
