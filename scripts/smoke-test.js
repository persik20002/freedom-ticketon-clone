'use strict';
/**
 * End-to-end smoke test: home -> event -> order -> receipt -> admin confirm -> ticket -> verify.
 * Runs against a temporary database and an ephemeral port.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const config = require('../src/config');
const { openDb } = require('../src/db');
const { seedDatabase } = require('../src/seed');
const { createApp } = require('../src/app');

const PNG_1X1 = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000000020001e221bc330000000049454e44ae426082',
  'hex',
);

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ticketon-smoke-'));
  const cfg = { ...config, DB_PATH: path.join(tmp, 'app.db'), UPLOAD_DIR: path.join(tmp, 'uploads'), BASE_URL: '' };
  const db = openDb(cfg.DB_PATH);
  seedDatabase(db);
  const app = createApp({ db, cfg });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const step = (name) => console.log('•', name);
  try {
    step('home page (ru)');
    let res = await fetch(`${base}/ru/`);
    assert.equal(res.status, 200);
    const home = await res.text();
    assert.match(home, /Тикетон/);

    step('event page + seats API');
    const event = db.prepare("SELECT * FROM events WHERE status = 'published' ORDER BY featured DESC, starts_at LIMIT 1").get();
    res = await fetch(`${base}/ru/events/${event.slug}`);
    assert.equal(res.status, 200);
    const seatsRes = await fetch(`${base}/api/events/${event.id}/seats`);
    assert.equal(seatsRes.status, 200);
    const seatsData = await seatsRes.json();
    const freeSeats = seatsData.seats.filter((s) => s.status === 'free').slice(0, 2);
    assert.equal(freeSeats.length, 2);

    step('checkout -> order');
    const form = new URLSearchParams({
      event: event.slug,
      seats: freeSeats.map((s) => s.seat_key).join(','),
      name: 'Тестовый Покупатель',
      phone: '+7 700 000 00 00',
      email: 'test@example.com',
      agree: 'on',
    });
    res = await fetch(`${base}/ru/checkout`, { method: 'POST', body: form, redirect: 'manual' });
    assert.equal(res.status, 302);
    const paymentUrl = res.headers.get('location');
    assert.match(paymentUrl, /^\/ru\/payment\/[a-f0-9]+$/);
    const token = paymentUrl.split('/').pop();

    step('payment page shows direct transfer details');
    res = await fetch(`${base}${paymentUrl}`);
    assert.equal(res.status, 200);
    const paymentHtml = await res.text();
    assert.match(paymentHtml, /временно недоступна/);
    assert.match(paymentHtml, /data-copy/);

    step('upload receipt');
    const fd = new FormData();
    fd.append('receipt', new Blob([PNG_1X1], { type: 'image/png' }), 'receipt.png');
    res = await fetch(`${base}/ru/payment/${token}/receipt`, { method: 'POST', body: fd, redirect: 'manual' });
    assert.equal(res.status, 302);
    assert.match(res.headers.get('location'), /uploaded=1/);
    const order = db.prepare('SELECT * FROM orders WHERE public_token = ?').get(token);
    assert.equal(order.status, 'awaiting_review');

    step('admin login');
    res = await fetch(`${base}/admin/login`, { method: 'POST', body: new URLSearchParams({ password: 'admin123' }), redirect: 'manual' });
    assert.equal(res.status, 302);
    const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    assert.match(cookie, /admin_sid=/);

    step('admin confirms order');
    res = await fetch(`${base}/admin/orders/${order.id}`, { headers: { cookie } });
    assert.equal(res.status, 200);
    const orderHtml = await res.text();
    const csrf = orderHtml.match(/name="csrf-token" content="([^"]+)"/)[1];
    res = await fetch(`${base}/admin/orders/${order.id}/confirm`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ _csrf: csrf }),
      redirect: 'manual',
    });
    assert.equal(res.status, 302);
    assert.match(res.headers.get('location'), /notice=confirmed/);
    const confirmed = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
    assert.equal(confirmed.status, 'confirmed');

    step('ticket page with QR');
    res = await fetch(`${base}/ru/ticket/${token}`);
    assert.equal(res.status, 200);
    const ticketHtml = await res.text();
    assert.match(ticketHtml, /data:image\/png;base64,/);
    assert.match(ticketHtml, /Электронный билет/);

    step('verify page valid');
    const ticket = db.prepare('SELECT * FROM tickets WHERE order_id = ?').get(order.id);
    res = await fetch(`${base}/ru/verify/${ticket.ticket_token}`);
    assert.equal(res.status, 200);
    const verifyHtml = await res.text();
    assert.match(verifyHtml, /Билет действителен/);

    step('i18n pages');
    for (const loc of ['kk', 'en']) {
      res = await fetch(`${base}/${loc}/`);
      assert.equal(res.status, 200);
      res = await fetch(`${base}/${loc}/legal/offer`);
      assert.equal(res.status, 200);
    }

    console.log('\nSMOKE OK: home -> event -> order -> receipt -> admin confirm -> ticket -> verify');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error('SMOKE FAILED:', error);
  process.exit(1);
});
