const api = require('../../utils/api');
const ui = require('../../utils/ui');
const { boot } = require('../../utils/page');

Page({
  data: {
    state: 'loading', stateText: '', form: { name: '', contact: '', note: '' }, saving: false,
  },

  async onLoad(options) {
    this.id = (options && options.id) || '';
    wx.setNavigationBarTitle({ title: this.id ? '编辑供应商' : '新增供应商' });
    if (!(await boot(this, 'manager'))) return;
    if (!this.id) {
      this.setData({ state: 'ready' });
      return;
    }
    const res = await api.call('providers.get', { id: this.id });
    if (!res.ok) {
      this.setData({ state: 'error', stateText: res.error });
      return;
    }
    const p = res.data;
    this.setData({ state: 'ready', form: { name: p.name, contact: p.contact, note: p.note } });
  },

  onRetry() { this.onLoad({ id: this.id }); },

  onInput(e) { this.setData({ [`form.${e.currentTarget.dataset.key}`]: e.detail.value }); },

  async onSave() {
    if (this.data.saving) return;
    const { form } = this.data;
    if (!form.name.trim()) return ui.fail('请填写供应商名称');
    if (!form.contact.trim()) return ui.fail('请填写联系方式');
    this.setData({ saving: true });
    const res = await api.call('providers.save', { id: this.id || undefined, ...form });
    this.setData({ saving: false });
    if (!res.ok) return ui.fail(res.error);
    getApp().markDirty('providers');
    ui.ok(this.id ? 'save' : 'create');
    setTimeout(() => wx.navigateBack(), 600);
  },
});
