// 团主收款码卡片：点开放大、长按可保存；没上传时显示提示文字。
Component({
  properties: {
    url: { type: String, value: '' },
    title: { type: String, value: '团主收款码' },
    hint: { type: String, value: '长按图片保存，再用微信「扫一扫 → 相册」付款' },
    emptyText: { type: String, value: '团主未提供收款码，请直接联系团主' },
  },
  methods: {
    onPreview() {
      if (this.data.url) wx.previewImage({ urls: [this.data.url], current: this.data.url });
    },
  },
});
