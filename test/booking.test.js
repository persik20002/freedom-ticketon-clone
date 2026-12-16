'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeTestApp } = require('./helpers');
const domain = require('../src/domain');
const { getSettings, setSetting } = require('../src/db');

const BUYER = { name: 'Test Buyer', phone: '+7 700 000 00 00', email: 't@example.com' };

function freeSeat(db, eventId) {
  return db.prepare("SELECT seat_key FROM event_seats WHERE event_id = ? AND status = 'free' LIMIT 1").get(eventId).seat_key;
}

test('seat hold is exclusive, expires after hold window and becomes re-bookable', async (t) => {
  let now = new Date('2026-12-16T10:00:00.000Z').getTime();
  const app = await makeTestApp({ clock: () => new Date(now).toISOString() });
  t.after(() => app.close());
  const { db } = app;
  const event = db.prepare("SELECT * FROM events WHERE status = 'published' LIMIT 1").get();
  const seatKey = freeSeat(db, event.id);
  const settings = getSettings(db);

  const order = domain.createOrder(db, { eventId: event.id, seatKeys: [seatKey], buyer: BUYER, locale: 'ru', settings, nowIso: new Date(now).toISOString() });
  assert.equal(order.status, 'pending_payment');
  assert.equal(order.fee_kzt, Number(settings.service_fee_per_ticket));

  assert.throws(
    () => domain.createOrder(db, { eventId: event.id, seatKeys: [seatKey], buyer: BUYER, locale: 'ru', settings, nowIso: new Date(now).toISOString() }),
    (error) => error instanceof domain.ConflictError && error.seats.includes(seatKey),
  );

  now += 31 * 60 * 1000;
  const seats = domain.getEventSeats(db, event.id, new Date(now).toISOString());
  assert.equal(seats.find((s) => s.seat_key === seatKey).status, 'free');
  assert.equal(db.prepare('SELECT status FROM orders WHERE id = ?').get(order.id).status, 'expired');

  const again = domain.createOrder(db, { eventId: event.id, seatKeys: [seatKey], buyer: BUYER, locale: 'ru', settings, nowIso: new Date(now).toISOString() });
  assert.equal(again.status, 'pending_payment');
});

test('confirm marks seats sold, issues one ticket per seat and is idempotent', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  const { db } = app;
  const event = db.prepare("SELECT * FROM events WHERE status = 'published' LIMIT 1").get();
  const keys = db.prepare("SELECT seat_key FROM event_seats WHERE event_id = ? AND status = 'free' LIMIT 2").all(event.id).map((r) => r.seat_key);
  const settings = getSettings(db);
  const order = domain.createOrder(db, { eventId: event.id, seatKeys: keys, buyer: BUYER, locale: 'ru', settings });

  const first = domain.confirmOrder(db, order.id);
  assert.equal(first.ok, true);
  assert.equal(domain.getTickets(db, order.id).length, 2);
  for (const key of keys) {
    assert.equal(db.prepare('SELECT status FROM event_seats WHERE event_id = ? AND seat_key = ?').get(event.id, key).status, 'sold');
  }
  const second = domain.confirmOrder(db, order.id);
  assert.equal(second.already, true);
  assert.equal(domain.getTickets(db, order.id).length, 2);
});

test('reject releases held seats and confirm after reject fails', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  const { db } = app;
  const event = db.prepare("SELECT * FROM events WHERE status = 'published' LIMIT 1").get();
  const seatKey = freeSeat(db, event.id);
  const settings = getSettings(db);
  const order = domain.createOrder(db, { eventId: event.id, seatKeys: [seatKey], buyer: BUYER, locale: 'ru', settings });

  domain.rejectOrder(db, order.id, 'fake receipt');
  assert.equal(db.prepare('SELECT status FROM orders WHERE id = ?').get(order.id).status, 'rejected');
  assert.equal(db.prepare('SELECT status FROM event_seats WHERE event_id = ? AND seat_key = ?').get(event.id, seatKey).status, 'free');
  assert.throws(() => domain.confirmOrder(db, order.id), (error) => error instanceof domain.OrderError && error.code === 'bad_status');
});

test('order total is snapshotted at creation time (fee change does not affect existing orders)', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  const { db } = app;
  const event = db.prepare("SELECT * FROM events WHERE status = 'published' LIMIT 1").get();
  const seatKey = freeSeat(db, event.id);
  const settings = getSettings(db);
  const order = domain.createOrder(db, { eventId: event.id, seatKeys: [seatKey], buyer: BUYER, locale: 'ru', settings });
  const totalBefore = order.total_kzt;

  setSetting(db, 'service_fee_per_ticket', '9999');
  const fresh = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
  assert.equal(fresh.total_kzt, totalBefore);
  assert.equal(fresh.fee_kzt, Number(settings.service_fee_per_ticket));
});

test('receipt upload extends hold and moves order to awaiting_review', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  const { db } = app;
  const event = db.prepare("SELECT * FROM events WHERE status = 'published' LIMIT 1").get();
  const seatKey = freeSeat(db, event.id);
  const settings = getSettings(db);
  const order = domain.createOrder(db, { eventId: event.id, seatKeys: [seatKey], buyer: BUYER, locale: 'ru', settings });
  const updated = domain.attachReceipt(db, order, 'abc.png', { settings });
  assert.equal(updated.status, 'awaiting_review');
  assert.equal(updated.receipt_path, 'abc.png');
  assert.ok(new Date(updated.hold_expires_at).getTime() > new Date(order.hold_expires_at).getTime());
});

test('admin seat toggle only switches free <-> blocked and respects held/sold', async (t) => {
  const app = await makeTestApp();
  t.after(() => app.close());
  const { db } = app;
  const event = db.prepare("SELECT * FROM events WHERE status = 'published' LIMIT 1").get();
  const seatKey = freeSeat(db, event.id);
  const toggled = domain.toggleSeatBlock(db, event.id, seatKey);
  assert.equal(toggled.status, 'blocked');
  const back = domain.toggleSeatBlock(db, event.id, seatKey);
  assert.equal(back.status, 'free');

  const settings = getSettings(db);
  const order = domain.createOrder(db, { eventId: event.id, seatKeys: [seatKey], buyer: BUYER, locale: 'ru', settings });
  assert.throws(() => domain.toggleSeatBlock(db, event.id, seatKey), (error) => error instanceof domain.OrderError && error.code === 'seat_locked');
  domain.confirmOrder(db, order.id);
  assert.throws(() => domain.toggleSeatBlock(db, event.id, seatKey), (error) => error instanceof domain.OrderError && error.code === 'seat_locked');
});
