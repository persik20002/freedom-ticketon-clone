'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeTestApp, adminLogin, PNG_1X1 } = require('./helpers');
const { detectReceiptType } = require('../src/app');

test('receipt magic-byte detection accepts images and PDF, rejects other content', () => {
  assert.equal(detectReceiptType(PNG_1X1), 'png');
  assert.equal(detectReceiptType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])), 'jpg');
  assert.equal(detectReceiptType(Buffer.from('RIFF0000WEBPVP8 ')), 'webp');
  assert.equal(detectReceiptType(Buffer.from('%PDF-1.7')), 'pdf');
  assert.equal(detectReceiptType(Buffer.from('hello world')), null);
  assert.equal(detectReceiptType(Buffer.from('<html>not an image</html>')), null);
});

test('uploading a text file as .jpg is rejected and order stays pending', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  const event = app.db.prepare("SELECT * FROM events WHERE status = 'published' LIMIT 1").get();
  const seatKey = app.db.prepare("SELECT seat_key FROM event_seats WHERE event_id = ? AND status = 'free' LIMIT 1").get(event.id).seat_key;
  const orderRes = await fetch(`${app.base}/api/orders`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ eventId: event.id, seats: [seatKey], name: 'Test Buyer', phone: '+7 700 000 00 00', email: 't@example.com', locale: 'ru' }),
  });
  const { token } = await orderRes.json();

  const fd = new FormData();
  fd.append('receipt', new Blob([Buffer.from('this is not an image')], { type: 'image/jpeg' }), 'receipt.jpg');
  const res = await fetch(`${app.base}/ru/payment/${token}/receipt`, { method: 'POST', body: fd, redirect: 'manual' });
  assert.equal(res.status, 302);
  assert.match(res.headers.get('location'), /error=bad_type/);
  const order = app.db.prepare('SELECT * FROM orders WHERE public_token = ?').get(token);
  assert.equal(order.status, 'pending_payment');
  assert.equal(order.receipt_path, null);
});

test('oversized receipt is rejected with error=too_large', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  const event = app.db.prepare("SELECT * FROM events WHERE status = 'published' LIMIT 1").get();
  const seatKey = app.db.prepare("SELECT seat_key FROM event_seats WHERE event_id = ? AND status = 'free' LIMIT 1").get(event.id).seat_key;
  const orderRes = await fetch(`${app.base}/api/orders`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ eventId: event.id, seats: [seatKey], name: 'Test Buyer', phone: '+7 700 000 00 00', email: 't@example.com', locale: 'ru' }),
  });
  const { token } = await orderRes.json();
  const big = Buffer.concat([PNG_1X1, Buffer.alloc(6 * 1024 * 1024)]);
  const fd = new FormData();
  fd.append('receipt', new Blob([big], { type: 'image/png' }), 'big.png');
  const res = await fetch(`${app.base}/ru/payment/${token}/receipt`, { method: 'POST', body: fd, redirect: 'manual' });
  assert.equal(res.status, 302);
  assert.match(res.headers.get('location'), /error=too_large/);
});

test('receipt is stored under a random name and served only to an authenticated admin', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  const event = app.db.prepare("SELECT * FROM events WHERE status = 'published' LIMIT 1").get();
  const seatKey = app.db.prepare("SELECT seat_key FROM event_seats WHERE event_id = ? AND status = 'free' LIMIT 1").get(event.id).seat_key;
  const orderRes = await fetch(`${app.base}/api/orders`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ eventId: event.id, seats: [seatKey], name: 'Test Buyer', phone: '+7 700 000 00 00', email: 't@example.com', locale: 'ru' }),
  });
  const { token } = await orderRes.json();
  const fd = new FormData();
  fd.append('receipt', new Blob([PNG_1X1], { type: 'image/png' }), '../../evil name.png');
  const res = await fetch(`${app.base}/ru/payment/${token}/receipt`, { method: 'POST', body: fd, redirect: 'manual' });
  assert.equal(res.status, 302);
  const order = app.db.prepare('SELECT * FROM orders WHERE public_token = ?').get(token);
  assert.match(order.receipt_path, /^[a-f0-9]{32}\.png$/);
  assert.equal(order.status, 'awaiting_review');

  const anon = await fetch(`${app.base}/admin/receipts/${order.receipt_path}`, { redirect: 'manual' });
  assert.equal(anon.status, 302);
  const login = await adminLogin(app.base);
  const authed = await fetch(`${app.base}/admin/receipts/${order.receipt_path}`, { headers: { cookie: login.cookie } });
  assert.equal(authed.status, 200);
  assert.equal(authed.headers.get('content-type'), 'image/png');
  assert.equal(authed.headers.get('x-content-type-options'), 'nosniff');
  const traversal = await fetch(`${app.base}/admin/receipts/..%2F..%2Fapp.db`, { headers: { cookie: login.cookie } });
  assert.equal(traversal.status, 404);
});
