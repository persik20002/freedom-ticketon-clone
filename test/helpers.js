'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const config = require('../src/config');
const { openDb } = require('../src/db');
const { seedDatabase } = require('../src/seed');
const { createApp } = require('../src/app');

async function makeTestApp({ clock } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ticketon-test-'));
  const cfg = { ...config, DB_PATH: path.join(tmp, 'app.db'), UPLOAD_DIR: path.join(tmp, 'uploads'), BASE_URL: '' };
  const db = openDb(cfg.DB_PATH);
  seedDatabase(db);
  const app = createApp({ db, cfg, clock });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    app,
    db,
    cfg,
    base,
    tmp,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      db.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    },
  };
}

async function adminLogin(base, password = 'admin123') {
  const res = await fetch(`${base}/admin/login`, {
    method: 'POST',
    body: new URLSearchParams({ password }),
    redirect: 'manual',
  });
  const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  let csrf = '';
  if (res.status === 302 && cookie.includes('admin_sid=')) {
    const page = await fetch(`${base}/admin`, { headers: { cookie } });
    const html = await page.text();
    const match = html.match(/name="csrf-token" content="([^"]+)"/);
    csrf = match ? match[1] : '';
  }
  return { status: res.status, cookie, csrf };
}

const PNG_1X1 = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000000020001e221bc330000000049454e44ae426082',
  'hex',
);

module.exports = { makeTestApp, adminLogin, PNG_1X1 };
