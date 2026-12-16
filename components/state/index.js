// 统一的非正常画面：加载中／失败可重试／空状态／无权限／停用（规格 U1）。
Component({
  properties: {
    state: { type: String, value: 'loading' },
    text: { type: String, value: '' },
    actionText: { type: String, value: '' },
  },
  methods: {
    onRetry() { this.triggerEvent('retry'); },
    onAction() { this.triggerEvent('action'); },
  },
});
