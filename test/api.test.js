'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeTestApp, adminLogin, PNG_1X1 } = require('./helpers');

async function createOrderViaApi(base, eventId, seatKey) {
  return fetch(`${base}/api/orders`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ eventId, seats: [seatKey], name: 'Test Buyer', phone: '+7 700 000 00 00', email: 't@example.com', locale: 'ru' }),
  });
}

test('public pages render in all three languages', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  for (const locale of ['ru', 'kk', 'en']) {
    for (const path of ['/', '/faq', '/contacts', '/my', '/legal/offer', '/legal/privacy', '/legal/refund', '/legal/reseller', '/legal/buyer-resale']) {
      const res = await fetch(`${app.base}/${locale}${path}`);
      assert.equal(res.status, 200, `${locale}${path}`);
    }
  }
  const event = app.db.prepare("SELECT slug FROM events WHERE status = 'published' LIMIT 1").get();
  for (const locale of ['ru', 'kk', 'en']) {
    const res = await fetch(`${app.base}/${locale}/events/${event.slug}`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, new RegExp(`<html lang="${locale}">`));
  }
  const missing = await fetch(`${app.base}/ru/events/does-not-exist`);
  assert.equal(missing.status, 404);
});

test('seat API returns seats and order API enforces exclusivity', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  const event = app.db.prepare("SELECT * FROM events WHERE status = 'published' LIMIT 1").get();
  const seatsRes = await fetch(`${app.base}/api/events/${event.id}/seats?locale=kk`);
  assert.equal(seatsRes.status, 200);
  const data = await seatsRes.json();
  assert.equal(data.ok, true);
  assert.ok(data.seats.length > 0);
  assert.ok(data.categories.length > 0);
  const free = data.seats.find((s) => s.status === 'free');

  const first = await createOrderViaApi(app.base, event.id, free.seat_key);
  assert.equal(first.status, 200);
  const firstJson = await first.json();
  assert.equal(firstJson.ok, true);
  assert.match(firstJson.token, /^[a-f0-9]{32}$/);

  const second = await createOrderViaApi(app.base, event.id, free.seat_key);
  assert.equal(second.status, 409);
  const secondJson = await second.json();
  assert.equal(secondJson.error, 'seats_unavailable');
  assert.deepEqual(secondJson.seats, [free.seat_key]);

  const statusRes = await fetch(`${app.base}/api/orders/${firstJson.token}/status`);
  assert.equal(statusRes.status, 200);
  assert.equal((await statusRes.json()).status, 'pending_payment');
});

test('checkout form validation rejects bad input', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  const event = app.db.prepare("SELECT * FROM events WHERE status = 'published' LIMIT 1").get();
  const seat = app.db.prepare("SELECT seat_key FROM event_seats WHERE event_id = ? AND status = 'free' LIMIT 1").get(event.id).seat_key;
  const baseForm = { event: event.slug, seats: seat, name: 'Test Buyer', phone: '+7 700 000 00 00', email: 't@example.com', agree: 'on' };

  for (const [patch, status] of [
    [{ name: 'A' }, 400],
    [{ phone: '123' }, 400],
    [{ email: 'nope' }, 400],
    [{ agree: '' }, 400],
  ]) {
    const res = await fetch(`${app.base}/ru/checkout`, { method: 'POST', body: new URLSearchParams({ ...baseForm, ...patch }), redirect: 'manual' });
    assert.equal(res.status, status);
  }
  assert.equal(app.db.prepare('SELECT COUNT(*) AS c FROM orders').get().c, 0);
});

test('full HTTP flow: order -> receipt -> admin confirm -> ticket -> verify', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  const event = app.db.prepare("SELECT * FROM events WHERE status = 'published' LIMIT 1").get();
  const seatKey = app.db.prepare("SELECT seat_key FROM event_seats WHERE event_id = ? AND status = 'free' LIMIT 1").get(event.id).seat_key;

  const orderRes = await createOrderViaApi(app.base, event.id, seatKey);
  const { token } = await orderRes.json();
  const order = app.db.prepare('SELECT * FROM orders WHERE public_token = ?').get(token);

  const paymentPage = await fetch(`${app.base}/ru/payment/${token}`);
  assert.equal(paymentPage.status, 200);
  assert.match(await paymentPage.text(), /временно недоступна/);

  const fd = new FormData();
  fd.append('receipt', new Blob([PNG_1X1], { type: 'image/png' }), 'receipt.png');
  const upload = await fetch(`${app.base}/ru/payment/${token}/receipt`, { method: 'POST', body: fd, redirect: 'manual' });
  assert.equal(upload.status, 302);
  assert.match(upload.headers.get('location'), /uploaded=1/);
  assert.equal(app.db.prepare('SELECT status FROM orders WHERE id = ?').get(order.id).status, 'awaiting_review');

  const login = await adminLogin(app.base);
  assert.equal(login.status, 302);
  assert.ok(login.csrf.length > 0);

  const noCsrf = await fetch(`${app.base}/admin/orders/${order.id}/confirm`, {
    method: 'POST',
    headers: { cookie: login.cookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({}),
    redirect: 'manual',
  });
  assert.equal(noCsrf.status, 403);

  const confirm = await fetch(`${app.base}/admin/orders/${order.id}/confirm`, {
    method: 'POST',
    headers: { cookie: login.cookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ _csrf: login.csrf }),
    redirect: 'manual',
  });
  assert.equal(confirm.status, 302);
  assert.match(confirm.headers.get('location'), /notice=confirmed/);

  const ticketPage = await fetch(`${app.base}/ru/ticket/${token}`);
  assert.equal(ticketPage.status, 200);
  const ticketHtml = await ticketPage.text();
  assert.match(ticketHtml, /data:image\/png;base64,/);
  assert.match(ticketHtml, /Электронный билет/);

  const ticket = app.db.prepare('SELECT * FROM tickets WHERE order_id = ?').get(order.id);
  const verify = await fetch(`${app.base}/ru/verify/${ticket.ticket_token}`);
  assert.equal(verify.status, 200);
  assert.match(await verify.text(), /Билет действителен/);

  const badVerify = await fetch(`${app.base}/ru/verify/0000000000000000`);
  assert.equal(badVerify.status, 200);
  assert.match(await badVerify.text(), /Билет не найден/);
});

test('admin pages require login and admin API requires CSRF', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  const page = await fetch(`${app.base}/admin`, { redirect: 'manual' });
  assert.equal(page.status, 302);
  assert.equal(page.headers.get('location'), '/admin/login');

  const apiNoAuth = await fetch(`${app.base}/api/admin/events/1/seat-toggle`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ seatKey: 'r1-s1' }),
  });
  assert.equal(apiNoAuth.status, 401);

  const login = await adminLogin(app.base);
  const event = app.db.prepare("SELECT * FROM events WHERE status = 'published' LIMIT 1").get();
  const seatKey = app.db.prepare("SELECT seat_key FROM event_seats WHERE event_id = ? AND status = 'free' LIMIT 1").get(event.id).seat_key;
  const noCsrf = await fetch(`${app.base}/api/admin/events/${event.id}/seat-toggle`, {
    method: 'POST',
    headers: { cookie: login.cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ seatKey }),
  });
  assert.equal(noCsrf.status, 403);
  const withCsrf = await fetch(`${app.base}/api/admin/events/${event.id}/seat-toggle`, {
    method: 'POST',
    headers: { cookie: login.cookie, 'content-type': 'application/json', 'x-csrf-token': login.csrf },
    body: JSON.stringify({ seatKey }),
  });
  assert.equal(withCsrf.status, 200);
  assert.equal((await withCsrf.json()).status, 'blocked');
});

test('wrong admin password is rejected and login rate limit locks after 5 failures', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  for (let i = 0; i < 5; i += 1) {
    const res = await fetch(`${app.base}/admin/login`, { method: 'POST', body: new URLSearchParams({ password: 'wrong' }), redirect: 'manual' });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/admin/login?error=1');
  }
  const locked = await fetch(`${app.base}/admin/login`, { method: 'POST', body: new URLSearchParams({ password: 'admin123' }), redirect: 'manual' });
  assert.equal(locked.headers.get('location'), '/admin/login?locked=1');
});
