/**
 * 本地后端：直接跑 cloudfunctions/api/app.js（与云端同一份业务程式），资料存在专案外的 JSON 档。
 * 给只有云开发免费版、想在本机完整测试的情况用。
 *
 * 启动：npm run local
 * 环境变数：
 *   PORT            默认 3917（3000、3100 常被其他开发服务占用）
 *   OWNER_OPENIDS   默认 dev-owner
 *   GUIDE_OPENIDS   默认 dev-guide（仅本地：直接当团主，省去审核）
 *   DATA_DIR        默认 ~/.zaoxiaban-local
 *
 * 身分：小程序在「我的 → 开发工具」选测试身分，经 x-dev-openid 标头带过来。
 */
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { handle, envFrom } = require('../cloudfunctions/api/app');
const { createMemoryDb } = require('./memoryDb');

const PORT = Number(process.env.PORT || 3917);
const DATA_DIR = process.env.DATA_DIR || path.join(os.homedir(), '.zaoxiaban-local');
const FILE_DIR = path.join(DATA_DIR, 'files');
const env = envFrom({
  OWNER_OPENIDS: process.env.OWNER_OPENIDS || 'dev-owner',
  ADMIN_OPENIDS: process.env.ADMIN_OPENIDS || '',
  GUIDE_OPENIDS: process.env.GUIDE_OPENIDS || 'dev-guide',
}, { allowGuideList: true });

const db = createMemoryDb({ file: path.join(DATA_DIR, 'db.json') });

const send = (res, code, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(code, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*' });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
};

const readBody = req => new Promise((resolve, reject) => {
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => resolve(Buffer.concat(chunks)));
  req.on('error', reject);
});

/** 极简 multipart 解析：只取第一个档案栏位（wx.uploadFile 一次只传一个档）。 */
const parseMultipartFile = (buf, contentType) => {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || '');
  if (!m) return null;
  const boundary = Buffer.from(`--${m[1] || m[2]}`);
  let start = buf.indexOf(boundary);
  while (start >= 0) {
    const next = buf.indexOf(boundary, start + boundary.length);
    if (next < 0) break;
    const part = buf.slice(start + boundary.length + 2, next - 2);
    const headerEnd = part.indexOf('\r\n\r\n');
    const header = part.slice(0, headerEnd).toString();
    const fileMatch = /filename="([^"]*)"/i.exec(header);
    if (fileMatch) return { filename: fileMatch[1], data: part.slice(headerEnd + 4) };
    start = next;
  }
  return null;
};

const ALLOWED_EXT = ['.png', '.jpg', '.jpeg', '.gif', '.webp'];
const MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);

    if (req.method === 'POST' && url.pathname === '/api') {
      const body = JSON.parse((await readBody(req)).toString() || '{}');
      const openId = String(req.headers['x-dev-openid'] || 'dev-owner');
      return send(res, 200, await handle({
        openId, action: body.action, data: body.data, db, env,
      }));
    }

    if (req.method === 'POST' && url.pathname === '/upload') {
      const file = parseMultipartFile(await readBody(req), req.headers['content-type']);
      const ext = file ? path.extname(file.filename).toLowerCase() : '';
      if (!file || !ALLOWED_EXT.includes(ext)) return send(res, 400, { ok: false, error: '只支持图片' });
      fs.mkdirSync(FILE_DIR, { recursive: true });
      const name = crypto.randomBytes(8).toString('hex') + ext;
      fs.writeFileSync(path.join(FILE_DIR, name), file.data);
      return send(res, 200, { ok: true, url: `http://localhost:${PORT}/files/${name}` });
    }

    if (req.method === 'GET' && url.pathname.startsWith('/files/')) {
      const name = path.basename(url.pathname);
      const full = path.join(FILE_DIR, name);
      if (!fs.existsSync(full)) return send(res, 404, { ok: false });
      return send(res, 200, fs.readFileSync(full), MIME[path.extname(name)] || 'application/octet-stream');
    }

    if (req.method === 'POST' && url.pathname === '/dev/reset') {
      db.reset();
      fs.rmSync(FILE_DIR, { recursive: true, force: true });
      return send(res, 200, { ok: true });
    }

    return send(res, 404, { ok: false, error: 'not found' });
  } catch (err) {
    console.error(err);
    return send(res, 500, { ok: false, error: '本地服务出错' });
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`本地后端已启动：http://localhost:${PORT}（资料：${DATA_DIR}）`);
  });
}

module.exports = { server };
