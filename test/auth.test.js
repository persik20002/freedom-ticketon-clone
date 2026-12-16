'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeTestApp } = require('./helpers');
const auth = require('../src/auth');
const { getSettings } = require('../src/db');

test('password hashing verifies correct and rejects wrong passwords', () => {
  const hash = auth.hashPassword('s3cret!');
  assert.ok(hash.includes(':'));
  assert.equal(auth.verifyPassword('s3cret!', hash), true);
  assert.equal(auth.verifyPassword('wrong', hash), false);
  assert.equal(auth.verifyPassword('s3cret!', ''), false);
});

test('session lifecycle: create, lookup, delete', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  const session = auth.createSession(app.db, 1);
  assert.match(session.token, /^[a-f0-9]{64}$/);
  assert.ok(session.csrf.length > 0);
  const found = auth.getSession(app.db, session.token);
  assert.ok(found);
  assert.equal(found.csrf_token, session.csrf);
  auth.deleteSession(app.db, session.token);
  assert.equal(auth.getSession(app.db, session.token), null);
});

test('admin password change works through the settings helper', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  auth.setAdminPassword(app.db, 'newpass123');
  assert.equal(auth.verifyPassword('newpass123', getSettings(app.db).admin_password_hash), true);
  assert.equal(auth.verifyPassword('admin123', getSettings(app.db).admin_password_hash), false);
  assert.throws(() => auth.setAdminPassword(app.db, '123'), /at least 6/);
});

test('logout invalidates the session cookie', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  const res = await fetch(`${app.base}/admin/login`, { method: 'POST', body: new URLSearchParams({ password: 'admin123' }), redirect: 'manual' });
  const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const page = await fetch(`${app.base}/admin`, { headers: { cookie } });
  const html = await page.text();
  const csrf = html.match(/name="csrf-token" content="([^"]+)"/)[1];
  const logout = await fetch(`${app.base}/admin/logout`, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ _csrf: csrf }),
    redirect: 'manual',
  });
  assert.equal(logout.status, 302);
  const after = await fetch(`${app.base}/admin`, { headers: { cookie }, redirect: 'manual' });
  assert.equal(after.status, 302);
  assert.equal(after.headers.get('location'), '/admin/login');
});
