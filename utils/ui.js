// 统一的操作提示与确认框（规格 U4）。
const RESULT = {
  create: '新增成功', save: '保存成功', update: '更新成功', remove: '删除成功', submit: '提交成功',
};

const ok = kind => wx.showToast({ title: RESULT[kind] || kind, icon: 'success' });
const fail = message => wx.showToast({ title: message || '操作失败，请稍后重试', icon: 'none', duration: 2500 });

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

/** 需要填写原因的确认框；取消回 null。 */
const prompt = (title, placeholder) => new Promise((resolve) => {
  wx.showModal({
    title,
    editable: true,
    placeholderText: placeholder,
    confirmColor: '#0e7c86',
    success: res => resolve(res.confirm ? String(res.content || '').trim() : null),
    fail: () => resolve(null),
  });
});

module.exports = {
  ok, fail, confirm, prompt,
};
