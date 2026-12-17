// 统一的操作提示与确认框（规格 U4）。
const RESULT = {
  create: '新增成功', save: '保存成功', update: '更新成功', remove: '删除成功', submit: '提交成功',
};

const ok = kind => wx.showToast({ title: RESULT[kind] || kind, icon: 'success' });
/** 失败提示；字多时提示框会截断，改用弹窗显示完整原因。 */
const fail = (message) => {
  const text = message || '操作失败，请稍后重试';
  if (text.length > 20) {
    wx.showModal({
      title: '提示', content: text, showCancel: false, confirmColor: '#0e7c86',
    });
    return;
  }
  wx.showToast({ title: text, icon: 'none', duration: 2500 });
};

const confirm = (content, { title = '请确认', confirmText = '确定', danger = false } = {}) => new Promise((resolve) => {
  wx.showModal({
    title,
    content,
    confirmText,
    confirmColor: danger ? '#d9363e' : '#0e7c86',
    success: res => resolve(Boolean(res.confirm)),
    fail: () => resolve(false),
  });
});

/** 需要填写文字的确认框（可带入原有内容）；取消回 null。 */
const prompt = (title, placeholder, content = '') => new Promise((resolve) => {
  wx.showModal({
    title,
    editable: true,
    placeholderText: placeholder,
    content,
    confirmColor: '#0e7c86',
    success: res => resolve(res.confirm ? String(res.content || '').trim() : null),
    fail: () => resolve(null),
  });
});

/** 送出期间显示遮罩「处理中」，防重复点击，结束一定关掉。 */
const withLoading = async (task, title = '处理中') => {
  wx.showLoading({ title, mask: true });
  try {
    return await task();
  } finally {
    wx.hideLoading();
  }
};

module.exports = {
  ok, fail, confirm, prompt, withLoading,
};
