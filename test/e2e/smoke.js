const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const automator = require('miniprogram-automator');

const owner = 'dev-owner';
const guide = 'dev-guide';
const customer = 'dev-customer-1';
const applicant = 'dev-customer-2';
const title = '星岛体验团';
const supplier = '星岛模拟商行';

async function post(openId, action, data = {}) {
  const url = action ? '/api' : '/dev/reset';
  const response = await fetch('http://localhost:3917' + url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-dev-openid': openId },
    body: JSON.stringify({ action, data }),
    signal: AbortSignal.timeout(10000),
  });
  const result = await response.json();
  assert(response.ok && result.ok, (action || url) + ' ' + (result.error || response.status));
  return result.data;
}

async function seed() {
  await post(owner);
  const users = {};
  for (const id of [owner, guide, customer, applicant]) {
    users[id] = await post(id, 'auth.login');
  }
  await post(owner, 'users.setGuide', { userId: users[guide].id, enabled: true });
  const provider = await post(guide, 'providers.save', { name: supplier, contact: '模拟联系人' });
  const day = 86400000;
  const group = await post(guide, 'groups.save', {
    title, departAt: Date.now() + day, closeAt: Date.now() + 3 * day,
    products: [
      { title: '星岛茶', tiers: [{ qty: 1, total: 10000 }, { qty: 6, total: 50000 }] },
      { title: '星岛饼', tiers: [{ qty: 1, total: 2000 }] },
      { title: '星岛糖', tiers: [{ qty: 1, total: 3000 }] },
    ],
  });
  const order = (qty, proxy = false) => post(proxy ? guide : customer, 'orders.create', {
    groupId: group.id, token: group.shareToken, proxy,
    customerName: proxy ? '模拟代购客' : '模拟团员', customerPhone: '13900000000',
    items: [{ productId: group.products[0].id, qty }],
  });
  const unpaid = await order(1);
  const pending = await order(2);
  await post(customer, 'orders.declare', { id: pending.id, method: '微信', amount: pending.total });
  await order(3, true);
  await post(applicant, 'guide.apply', { realName: '模拟申请人', phone: '13800000002' });
  users[customer] = await post(customer, 'auth.login');
  return { users, group, unpaid, provider };
}

async function waitFor(check, message) {
  const end = Date.now() + 10000;
  do {
    if (await check()) return;
    await delay(150);
  } while (Date.now() < end);
  throw new Error(message);
}

async function checkPrice(page) {
  const plus = (await page.$$('.step'))[1];
  assert.equal(await plus.text(), '＋');
  for (let qty = 1; qty <= 7; qty++) {
    await plus.tap();
    await waitFor(async () => (await page.data()).pickedCount === qty, '数量未更新到 ' + qty);
  }
  await waitFor(async () => {
    const total = await page.$('.total');
    return total && (await total.text()).trim() === '¥600';
  }, '七件应为 ¥600');
}

async function run(mp, { users, group, unpaid, provider }, report) {
  const id = '?id=' + group.id;
  const cases = [
    [guide, 'groups', '', '.gc-title', title],
    [guide, 'group-detail', id, '.g-title', title],
    [guide, 'group-edit', '', '.primary', '开团'],
    [guide, 'group-edit', id, '.primary', '保存', data => assert.equal(data.form.title, title)],
    [guide, 'order-create', id + '&proxy=1', '.primary', '代客下单'],
    [guide, 'providers', '', '.strong', supplier],
    [guide, 'provider-edit', '?id=' + provider.id, '.primary', '保存', data => assert.equal(data.form.name, supplier)],
    [customer, 'orders', '', 'order-card', null, data => assert(data.list.some(o => o.id === unpaid.id))],
    [customer, 'order-detail', '?id=' + unpaid.id, '.big-tag', '待付款'],
    [customer, 'order-create', id + '&t=' + group.shareToken, '.g-title', title, (_, page) => checkPrice(page)],
    [customer, 'me', '', '.name', users[customer].displayName],
    [customer, 'profile', '', '.avatar-btn'],
    [applicant, 'guide-apply', '', '.tag', '审核中'],
    [owner, 'users', '', '.apply', '模拟申请人'],
    [owner, 'logs', '', '.strong'],
  ];
  let current;
  let directory;
  for (const [identity, route, query, selector, expected, extra] of cases) {
    try {
      if (current !== identity) {
        await mp.evaluate(openId => {
          wx.setStorageSync('zx_backend', 'local');
          wx.setStorageSync('zx_dev_openid', openId);
          getApp().globalData.user = null;
          getApp().login(true);
        }, identity);
        await waitFor(async () => {
          const user = await mp.evaluate(() => getApp().globalData.user);
          return user && user.id === users[identity].id;
        }, '登录失败');
        current = identity;
      }
      const page = await mp.reLaunch('/pages/' + route + '/index' + query);
      assert.equal(page.path, 'pages/' + route + '/index');
      await waitFor(async () => {
        const data = await page.data();
        for (const key of ['state', 'pageState']) {
          if (data[key] && !['loading', 'ready'].includes(data[key])) {
            throw new Error(data[key] + ' ' + data[key + 'Text']);
          }
        }
        if (data.state !== 'ready' || data.pageState === 'loading') return false;
        const el = await page.$(selector);
        return el && (!expected || (await el.text()).includes(expected));
      }, '找不到 ' + selector + ' ' + (expected || ''));
      if (extra) await extra(await page.data(), page);
      report.pass++;
    } catch (err) {
      const failure = { identity, route, query, error: err.message };
      report.failures.push(failure);
      try {
        directory ||= fs.mkdtempSync(path.join(os.tmpdir(), 'zaoxiaban-'));
        const file = path.join(directory, report.failures.length + '-' + route + '.png');
        await mp.screenshot({ path: file });
        console.error(file);
      } catch (error) {
        failure.screenshotError = error.message;
      }
    }
  }
}

async function main() {
  const report = { pass: 0, fail: 0, failures: [] };
  let mp;
  try {
    const fixtures = await seed();
    mp = await automator.launch({
      cliPath: '/Applications/wechatwebdevtools.app/Contents/MacOS/cli',
      projectPath: path.resolve(__dirname, '../..'),
    });
    await run(mp, fixtures, report);
  } catch (err) {
    report.failures.push({ error: err.message });
  } finally {
    if (mp) {
      try { await mp.close(); }
      catch (err) { report.failures.push({ close: err.message }); }
    }
    report.fail = report.failures.length;
    console.log(JSON.stringify(report));
    if (report.fail) process.exitCode = 1;
  }
}

if (require.main === module) main();
