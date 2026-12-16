// 个人资料：昵称、头像、手机，都是选填。
const api = require('../../utils/api');
const ui = require('../../utils/ui');
const { boot } = require('../../utils/page');
const { isValidPhone } = require('../../utils/rules');

Page({
  data: {
    state: 'loading', stateText: '', form: { nickname: '', phone: '', avatarUrl: '' }, saving: false,
  },

  async onLoad() {
    const user = await boot(this);
    if (!user) return;
    this.setData({ state: 'ready', form: { nickname: user.nickname, phone: user.phone, avatarUrl: user.avatarUrl } });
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
