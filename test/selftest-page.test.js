// 开发自测页本身的逻辑：用本地记忆体后端跑一遍，除了「后端是云端」与「小程序码」（本地没有），其他都要通过。
const test = require('node:test');
const assert = require('node:assert/strict');
const { createRuntime, flush } = require('./harness');

test('開發自測頁：本地跑完整流程', async () => {
  const rt = createRuntime();
  await rt.loginAs('dev-owner');
  const p = await rt.openPage('pages/dev-selftest/index');
  for (let i = 0; i < 50 && !p.data.done; i += 1) await flush();
  assert.equal(p.data.done, true);
  const fails = p.data.lines.filter(l => l.startsWith('FAIL'));
  assert.deepEqual(fails.map(l => l.split(' ')[1]), ['资料后端是云端', '小程序码'], p.data.lines.join('\n'));
  assert.ok(p.data.lines.some(l => l.startsWith('PASS 下单 7 件')));
  assert.ok(p.data.lines.some(l => l.startsWith('PASS 订单状态为已收款')));
});
