// 订单卡片：全站唯一的订单列表呈现。资料由 utils/format.js 的 orderCard 产生。
Component({
  properties: {
    order: { type: Object, value: {} },
    showCustomer: { type: Boolean, value: false },
  },
  methods: {
    onTap() {
      wx.navigateTo({ url: `/pages/order-detail/index?id=${this.data.order.id}` });
    },
  },
});
