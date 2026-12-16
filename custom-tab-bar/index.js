// 依角色显示底部导览：纯客户只有「我的订单／我的」；团主与管理员有「团单／订单／我的」。
const tabsFor = (user) => {
  const manager = Boolean(user && user.isManager);
  const list = [];
  if (manager) list.push({ path: '/pages/groups/index', text: '团单' });
  list.push({ path: '/pages/orders/index', text: manager ? '订单' : '我的订单' });
  list.push({ path: '/pages/me/index', text: '我的' });
  return list;
};

Component({
  data: { list: [], selected: '' },
  methods: {
    sync(path) {
      const { user } = getApp().globalData;
      this.setData({ list: tabsFor(user), selected: `/${path}` });
    },
    onTap(e) {
      const { path } = e.currentTarget.dataset;
      if (path !== this.data.selected) wx.switchTab({ url: path });
    },
  },
});
