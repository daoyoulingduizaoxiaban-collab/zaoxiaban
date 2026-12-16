// 开团／编辑团单／复制团单。商品只在这里新增（没有商品库，决策 6）。
const api = require('../../utils/api');
const ui = require('../../utils/ui');
const { boot } = require('../../utils/page');
const { yuanToFen, fenToYuan, getTiersError } = require('../../utils/rules');
const { dateTime, toMs } = require('../../utils/format');

const splitMs = (ms) => {
  const text = ms ? dateTime(ms) : '';
  return { date: text.slice(0, 10), time: text.slice(11, 16) };
};

const emptyProduct = () => ({
  key: `p${Date.now()}${Math.random().toString(36).slice(2, 6)}`,
  id: '',
  title: '',
  tiers: [{ qty: '1', total: '' }],
  images: [],
  providerId: '',
  providerName: '',
});

const toFormProduct = (p, keepId) => ({
  key: p.id,
  id: keepId ? p.id : '',
  title: p.title,
  tiers: p.tiers.map(t => ({ qty: String(t.qty), total: fenToYuan(t.total) })),
  images: p.images.slice(),
  providerId: p.provider ? p.provider.id : '',
  providerName: p.provider ? p.provider.name : '',
});

Page({
  data: {
    state: 'loading',
    stateText: '',
    mode: 'create',
    form: {
      title: '', description: '', notice: '', departDate: '', departTime: '', closeDate: '', closeTime: '',
    },
    products: [emptyProduct()],
    providerNames: ['不指定供应商'],
    today: '',
    saving: false,
  },

  async onLoad(options) {
    this.options = options || {};
    const mode = this.options.id ? 'edit' : (this.options.copyFrom ? 'copy' : 'create');
    wx.setNavigationBarTitle({ title: { create: '开团', edit: '编辑团单', copy: '复制团单' }[mode] });
    this.setData({ mode, today: dateTime(Date.now()).slice(0, 10) });
    if (!(await boot(this, 'manager'))) return;
    this.load();
  },

  async load() {
    const sourceId = this.options.id || this.options.copyFrom;
    const [providers, source] = await Promise.all([
      api.call('providers.list', { activeOnly: true }),
      sourceId ? api.call('groups.get', { id: sourceId }) : Promise.resolve(null),
    ]);
    if (!providers.ok || (source && !source.ok)) {
      this.setData({ state: 'error', stateText: (source && source.error) || providers.error });
      return;
    }
    // 供应商清单只取第一页（20 家）已足够开团挑选
    this.providers = providers.data.list;
    const patch = {
      state: 'ready',
      providerNames: ['不指定供应商'].concat(this.providers.map(p => p.name)),
    };
    if (source) {
      const g = source.data;
      const copying = this.data.mode === 'copy';
      const future = ms => (!copying || ms > Date.now() ? ms : 0);
      const d = splitMs(future(g.departAt));
      const c = splitMs(future(g.closeAt));
      patch.form = {
        title: copying ? `${g.title}（副本）`.slice(0, 20) : g.title,
        description: g.description,
        notice: g.notice,
        departDate: d.date,
        departTime: d.time,
        closeDate: c.date,
        closeTime: c.time,
      };
      patch.products = g.products.map(p => toFormProduct(p, !copying));
    }
    this.setData(patch);
  },

  onRetry() { this.onLoad(this.options); },

  onInput(e) { this.setData({ [`form.${e.currentTarget.dataset.key}`]: e.detail.value }); },

  onPicker(e) { this.setData({ [`form.${e.currentTarget.dataset.key}`]: e.detail.value }); },

  /* ── 商品 ── */
  onAddProduct() {
    if (this.data.products.length >= 50) return ui.fail('一个团单最多 50 件商品');
    this.setData({ products: this.data.products.concat(emptyProduct()) });
  },

  async onRemoveProduct(e) {
    const { i } = e.currentTarget.dataset;
    const p = this.data.products[i];
    if (p.title && !(await ui.confirm(`移除「${p.title}」？`))) return;
    const products = this.data.products.slice();
    products.splice(i, 1);
    this.setData({ products });
  },

  onProductInput(e) {
    const { i, key } = e.currentTarget.dataset;
    this.setData({ [`products[${i}].${key}`]: e.detail.value });
  },

  onTierInput(e) {
    const { i, t, key } = e.currentTarget.dataset;
    this.setData({ [`products[${i}].tiers[${t}].${key}`]: e.detail.value });
  },

  onAddTier(e) {
    const { i } = e.currentTarget.dataset;
    const tiers = this.data.products[i].tiers;
    if (tiers.length >= 5) return ui.fail('每件商品最多 5 个价格档');
    this.setData({ [`products[${i}].tiers`]: tiers.concat({ qty: '', total: '' }) });
  },

  onRemoveTier(e) {
    const { i, t } = e.currentTarget.dataset;
    const tiers = this.data.products[i].tiers.slice();
    tiers.splice(t, 1);
    this.setData({ [`products[${i}].tiers`]: tiers });
  },

  onProvider(e) {
    const { i } = e.currentTarget.dataset;
    const idx = Number(e.detail.value);
    const p = idx > 0 ? this.providers[idx - 1] : null;
    this.setData({
      [`products[${i}].providerId`]: p ? p.id : '',
      [`products[${i}].providerName`]: p ? p.name : '',
    });
  },

  async onAddImage(e) {
    const { i } = e.currentTarget.dataset;
    const images = this.data.products[i].images;
    try {
      const urls = await api.chooseAndUpload(3 - images.length, 'products');
      if (urls.length) this.setData({ [`products[${i}].images`]: images.concat(urls) });
    } catch (err) {
      ui.fail(err.message);
    }
  },

  onDelImage(e) {
    const { i, j } = e.currentTarget.dataset;
    const images = this.data.products[i].images.slice();
    images.splice(j, 1);
    this.setData({ [`products[${i}].images`]: images });
  },

  /* ── 存档 ── */
  buildPayload() {
    const { form, products } = this.data;
    if (!form.title.trim()) return { error: '请填写团单名称' };
    const departAt = toMs(form.departDate, form.departTime);
    const closeAt = toMs(form.closeDate, form.closeTime);
    if (!departAt || !form.departTime) return { error: '请选择出团日期与时间' };
    if (!closeAt || !form.closeTime) return { error: '请选择收单截止日期与时间' };
    if (departAt > closeAt) return { error: '出团时间不能晚于收单截止时间' };
    if (!products.length) return { error: '请至少添加一件商品' };
    const list = [];
    for (let i = 0; i < products.length; i += 1) {
      const p = products[i];
      const name = p.title.trim() || `第 ${i + 1} 件商品`;
      if (!p.title.trim()) return { error: `请填写${name}的名称` };
      const tiers = p.tiers.map(t => ({ qty: Number(t.qty), total: yuanToFen(t.total) }));
      if (tiers.some(t => !Number.isInteger(t.qty) || Number.isNaN(t.total))) return { error: `「${name}」的数量或价格格式不对` };
      const err = getTiersError(tiers);
      if (err) return { error: `「${name}」：${err}` };
      list.push({
        id: p.id || undefined, title: p.title.trim(), tiers, images: p.images, providerId: p.providerId,
      });
    }
    return {
      payload: {
        id: this.data.mode === 'edit' ? this.options.id : undefined,
        copyFrom: this.data.mode === 'copy' ? this.options.copyFrom : undefined,
        title: form.title.trim(),
        description: form.description,
        notice: form.notice,
        departAt,
        closeAt,
        products: list,
      },
    };
  },

  async onSave() {
    if (this.data.saving) return;
    const { error, payload } = this.buildPayload();
    if (error) return ui.fail(error);
    this.setData({ saving: true });
    const res = await api.call('groups.save', payload);
    this.setData({ saving: false });
    if (!res.ok) return ui.fail(res.error);
    getApp().markDirty('groups', 'groupDetail', 'orders');
    ui.ok(this.data.mode === 'edit' ? 'save' : 'create');
    setTimeout(() => {
      if (this.data.mode === 'edit') wx.navigateBack();
      else wx.redirectTo({ url: `/pages/group-detail/index?id=${res.data.id}` });
    }, 600);
  },
});
