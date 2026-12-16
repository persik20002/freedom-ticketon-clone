'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { makeTestApp, adminLogin } = require('./helpers');
const { setSetting, getSettings } = require('../src/db');
const domain = require('../src/domain');

function crocopaySign(secret, payload) {
  const base = [payload.timestamp, payload.subtotal, payload.percentage, payload.charge_percentage, payload.charge_fixed, payload.total].join('|');
  return crypto.createHmac('sha256', secret).update(base).digest('hex');
}

function crocopayPayload(totalKzt, timestampSec = Math.floor(Date.now() / 1000)) {
  const minor = totalKzt * 100;
  const payload = { timestamp: timestampSec, subtotal: minor, percentage: 0, charge_percentage: 0, charge_fixed: 0, total: minor };
  payload.sign = crocopaySign('testsecret', payload);
  return payload;
}

async function apiOrder(base, eventId, seatKey) {
  const res = await fetch(`${base}/api/orders`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ eventId, seats: [seatKey], name: 'Test Buyer', phone: '+7 700 000 00 00', email: 't@example.com', locale: 'ru' }),
  });
  return { status: res.status, body: await res.json() };
}

test('changing event venue regenerates seats and prices', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  const login = await adminLogin(app.base);
  const event = app.db.prepare('SELECT * FROM events WHERE id = 1').get();
  const oldSeats = app.db.prepare('SELECT COUNT(*) AS c FROM event_seats WHERE event_id = 1').get().c;
  const oldVenue = app.db.prepare('SELECT * FROM venues WHERE id = ?').get(event.venue_id);
  const newVenue = app.db.prepare('SELECT * FROM venues WHERE id = 1').get();
  assert.notEqual(event.venue_id, newVenue.id);
  assert.notEqual(oldVenue.id, newVenue.id);

  const form = new URLSearchParams({
    _csrf: login.csrf,
    city_id: String(newVenue.city_id),
    venue_id: String(newVenue.id),
    category: event.category,
    starts_at: '2026-12-19T18:30',
    title_ru: event.title_ru,
    title_kk: event.title_kk,
    title_en: event.title_en,
    description_ru: event.description_ru,
    poster_path: event.poster_path,
    age_rating: event.age_rating,
    duration: event.duration,
    status: 'published',
    price_parter: '10000',
    price_balcony: '7000',
    price_gallery: '5000',
  });
  const res = await fetch(`${app.base}/admin/events/1`, {
    method: 'POST',
    headers: { cookie: login.cookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: form,
    redirect: 'manual',
  });
  assert.equal(res.status, 302);
  assert.match(res.headers.get('location'), /notice=saved/);

  const newSeats = app.db.prepare('SELECT COUNT(*) AS c FROM event_seats WHERE event_id = 1').get().c;
  const expected = app.db.prepare('SELECT COALESCE(SUM(seats), 0) AS c FROM hall_rows WHERE venue_id = 1').get().c;
  assert.notEqual(newSeats, oldSeats);
  assert.equal(newSeats, expected);
  assert.equal(app.db.prepare('SELECT venue_id FROM events WHERE id = 1').get().venue_id, 1);
  const gallery = app.db.prepare("SELECT price_kzt FROM event_prices WHERE event_id = 1 AND category_code = 'gallery'").get();
  assert.equal(gallery.price_kzt, 5000);
  assert.equal(app.db.prepare("SELECT COUNT(*) AS c FROM event_seats WHERE event_id = 1 AND category_code = 'gallery'").get().c > 0, true);
  assert.equal(app.db.prepare('SELECT COUNT(*) AS c FROM event_seats WHERE event_id = 1 AND category_code = ?').get('parter').c > 0, true);
});

test('venue layout edit propagates to events without orders and is blocked when orders exist', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  const login = await adminLogin(app.base);
  const venue = app.db.prepare('SELECT * FROM venues WHERE id = 5').get();
  const oldRows = app.db.prepare('SELECT COUNT(*) AS c FROM hall_rows WHERE venue_id = 5').get().c;
  const oldEventSeats = app.db.prepare('SELECT COUNT(*) AS c FROM event_seats WHERE event_id IN (SELECT id FROM events WHERE venue_id = 5)').get().c;

  const catsText = 'parter|Партер|Партер|Stalls|9000\nbalcony|Балкон|Балкон|Balcony|6000';
  const rowsText = Array.from({ length: oldRows + 1 }, (_, i) => `Ряд ${i + 1}|12|${i < 4 ? 'parter' : 'balcony'}`).join('\n');
  const form = new URLSearchParams({ _csrf: login.csrf, city_id: String(venue.city_id), name: venue.name, address: venue.address, hall_name: venue.hall_name, categories: catsText, rows: rowsText });
  let res = await fetch(`${app.base}/admin/venues/5`, {
    method: 'POST',
    headers: { cookie: login.cookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: form,
    redirect: 'manual',
  });
  assert.equal(res.status, 302);
  const newEventSeats = app.db.prepare('SELECT COUNT(*) AS c FROM event_seats WHERE event_id IN (SELECT id FROM events WHERE venue_id = 5)').get().c;
  assert.ok(newEventSeats > oldEventSeats, 'event seats should grow after adding a row');
  assert.equal(app.db.prepare('SELECT COUNT(*) AS c FROM hall_rows WHERE venue_id = 5').get().c, oldRows + 1);

  // create an order on an event at this venue, then structural edit must be blocked
  const event = app.db.prepare('SELECT * FROM events WHERE venue_id = 5 LIMIT 1').get();
  const seatKey = app.db.prepare("SELECT seat_key FROM event_seats WHERE event_id = ? AND status = 'free' LIMIT 1").get(event.id).seat_key;
  const created = await apiOrder(app.base, event.id, seatKey);
  assert.equal(created.status, 200);
  const rowsText2 = rowsText + '\nРяд 99|12|balcony';
  const form2 = new URLSearchParams({ _csrf: login.csrf, city_id: String(venue.city_id), name: venue.name, address: venue.address, hall_name: venue.hall_name, categories: catsText, rows: rowsText2 });
  res = await fetch(`${app.base}/admin/venues/5`, {
    method: 'POST',
    headers: { cookie: login.cookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: form2,
    redirect: 'manual',
  });
  assert.equal(res.status, 302);
  assert.match(res.headers.get('location'), /error=/);
  assert.equal(app.db.prepare('SELECT COUNT(*) AS c FROM hall_rows WHERE venue_id = 5').get().c, oldRows + 1);
});

test('CrocoPay webhook binds provider, amount, freshness and signature reuse', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  setSetting(app.db, 'payment_mode', 'crocopay');
  setSetting(app.db, 'crocopay_client_id', 'test-client');
  setSetting(app.db, 'crocopay_client_secret', 'testsecret');
  const event = app.db.prepare("SELECT * FROM events WHERE status = 'published' LIMIT 1").get();
  const freeSeats = app.db.prepare("SELECT seat_key FROM event_seats WHERE event_id = ? AND status = 'free' LIMIT 2").all(event.id).map((r) => r.seat_key);
  const first = await apiOrder(app.base, event.id, freeSeats[0]);
  assert.equal(first.status, 200);
  const order1 = app.db.prepare('SELECT * FROM orders WHERE public_token = ?').get(first.body.token);
  assert.equal(order1.payment_provider, 'crocopay');

  const post = (token, payload) =>
    fetch(`${app.base}/webhooks/crocopay?order=${token}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });

  // wrong amount
  let res = await post(order1.public_token, crocopayPayload(order1.total_kzt + 5));
  assert.equal(res.status, 409);
  assert.equal(app.db.prepare('SELECT status FROM orders WHERE id = ?').get(order1.id).status, 'pending_payment');

  // stale timestamp
  res = await post(order1.public_token, crocopayPayload(order1.total_kzt, Math.floor(Date.now() / 1000) - 3600));
  assert.equal(res.status, 409);

  // bad signature
  const bad = crocopayPayload(order1.total_kzt);
  bad.sign = '0'.repeat(64);
  res = await post(order1.public_token, bad);
  assert.equal(res.status, 403);

  // valid callback confirms
  const valid = crocopayPayload(order1.total_kzt);
  res = await post(order1.public_token, valid);
  assert.equal(res.status, 200);
  assert.equal(app.db.prepare('SELECT status FROM orders WHERE id = ?').get(order1.id).status, 'confirmed');

  // replay same signature for a different order with the same amount must fail
  const second = await apiOrder(app.base, event.id, freeSeats[1]);
  const order2 = app.db.prepare('SELECT * FROM orders WHERE public_token = ?').get(second.body.token);
  // make amount equal to order1 for the replay scenario
  app.db.prepare('UPDATE orders SET total_kzt = ? WHERE id = ?').run(order1.total_kzt, order2.id);
  res = await post(order2.public_token, valid);
  assert.equal(res.status, 409);
  assert.equal(app.db.prepare('SELECT status FROM orders WHERE id = ?').get(order2.id).status, 'pending_payment');
});

test('direct-transfer order cannot be confirmed by CrocoPay webhook', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  setSetting(app.db, 'crocopay_client_secret', 'testsecret');
  const event = app.db.prepare("SELECT * FROM events WHERE status = 'published' LIMIT 1").get();
  const seatKey = app.db.prepare("SELECT seat_key FROM event_seats WHERE event_id = ? AND status = 'free' LIMIT 1").get(event.id).seat_key;
  const created = await apiOrder(app.base, event.id, seatKey);
  const order = app.db.prepare('SELECT * FROM orders WHERE public_token = ?').get(created.body.token);
  assert.equal(order.payment_provider, 'direct_transfer');
  const res = await fetch(`${app.base}/webhooks/crocopay?order=${order.public_token}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(crocopayPayload(order.total_kzt)),
  });
  assert.equal(res.status, 409);
  assert.equal(app.db.prepare('SELECT status FROM orders WHERE id = ?').get(order.id).status, 'pending_payment');
});

test('draft and past events are not sellable', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  const draft = app.db.prepare('SELECT * FROM events WHERE id = 2').get();
  app.db.prepare("UPDATE events SET status = 'draft' WHERE id = ?").run(draft.id);
  let res = await fetch(`${app.base}/ru/events/${draft.slug}`);
  assert.equal(res.status, 404);

  const past = app.db.prepare('SELECT * FROM events WHERE id = 3').get();
  app.db.prepare('UPDATE events SET starts_at = ? WHERE id = ?').run('2020-01-01T00:00:00.000Z', past.id);
  res = await fetch(`${app.base}/ru/events/${past.slug}`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Событие уже прошло/);

  const seatKey = app.db.prepare("SELECT seat_key FROM event_seats WHERE event_id = ? AND status = 'free' LIMIT 1").get(past.id).seat_key;
  res = await fetch(`${app.base}/ru/checkout?event=${past.slug}&seats=${seatKey}`);
  assert.equal(res.status, 400);
  assert.match(await res.text(), /Событие уже прошло/);

  const api = await apiOrder(app.base, past.id, seatKey);
  assert.equal(api.status, 400);
  assert.equal(api.body.error, 'event_past');
  assert.equal(app.db.prepare('SELECT COUNT(*) AS c FROM orders').get().c, 0);
});

test('checkout POST awaits CrocoPay link creation before redirecting', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  setSetting(app.db, 'payment_mode', 'crocopay');
  // no keys configured -> link creation fails fast, order still created and redirect happens with fallback
  const event = app.db.prepare("SELECT * FROM events WHERE status = 'published' LIMIT 1").get();
  const seatKey = app.db.prepare("SELECT seat_key FROM event_seats WHERE event_id = ? AND status = 'free' LIMIT 1").get(event.id).seat_key;
  const res = await fetch(`${app.base}/ru/checkout`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ event: event.slug, seats: seatKey, name: 'Test Buyer', phone: '+7 700 000 00 00', email: 't@example.com', agree: 'on' }),
    redirect: 'manual',
  });
  assert.equal(res.status, 302);
  const token = res.headers.get('location').split('/').pop();
  const order = app.db.prepare('SELECT * FROM orders WHERE public_token = ?').get(token);
  assert.equal(order.payment_provider, 'crocopay');
  const page = await (await fetch(`${app.base}/ru/payment/${token}`)).text();
  assert.match(page, /Не удалось создать платёж через CrocoPay/);
  assert.match(page, /временно недоступна/);
});
