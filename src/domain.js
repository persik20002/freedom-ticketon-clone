'use strict';
const { randomToken, audit, transaction } = require('./db');

class ConflictError extends Error {
  constructor(seats) {
    super('seats_unavailable');
    this.seats = seats;
  }
}

class OrderError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function expireOrdersInTx(db, nowIso) {
  const stale = db
    .prepare(
      "SELECT id FROM orders WHERE status IN ('pending_payment','awaiting_review') AND hold_expires_at IS NOT NULL AND hold_expires_at < ?",
    )
    .all(nowIso);
  for (const order of stale) {
    db.prepare("UPDATE event_seats SET status = 'free', order_id = NULL, updated_at = ? WHERE order_id = ? AND status = 'held'").run(
      nowIso,
      order.id,
    );
    db.prepare("UPDATE orders SET status = 'expired' WHERE id = ?").run(order.id);
    audit(db, 'order_expired', { orderId: order.id });
  }
  return stale.length;
}

function expireOrders(db, nowIso = new Date().toISOString()) {
  return transaction(db, () => expireOrdersInTx(db, nowIso));
}

function expireOrderIfNeeded(db, order, nowIso = new Date().toISOString()) {
  if (!order) return order;
  if (!['pending_payment', 'awaiting_review'].includes(order.status)) return order;
  if (!order.hold_expires_at || order.hold_expires_at >= nowIso) return order;
  transaction(db, () => {
    db.prepare("UPDATE event_seats SET status = 'free', order_id = NULL, updated_at = ? WHERE order_id = ? AND status = 'held'").run(
      nowIso,
      order.id,
    );
    db.prepare("UPDATE orders SET status = 'expired' WHERE id = ?").run(order.id);
    audit(db, 'order_expired', { orderId: order.id });
  });
  return db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
}

function getEventSeats(db, eventId, nowIso = new Date().toISOString()) {
  expireOrders(db, nowIso);
  return db
    .prepare(
      'SELECT seat_key, row_index, row_label, seat_number, category_code, price_kzt, status FROM event_seats WHERE event_id = ? ORDER BY row_index, seat_number',
    )
    .all(eventId);
}

function createOrder(db, { eventId, seatKeys, buyer, locale, settings, nowIso = new Date().toISOString() }) {
  const keys = [...new Set(Array.isArray(seatKeys) ? seatKeys.map(String) : [])];
  if (keys.length === 0) throw new OrderError('no_seats');
  if (keys.length > 10) throw new OrderError('too_many_seats');

  const event = db.prepare("SELECT * FROM events WHERE id = ? AND status = 'published'").get(eventId);
  if (!event) throw new OrderError('event_not_found');
  if (new Date(event.starts_at).getTime() < new Date(nowIso).getTime()) throw new OrderError('event_past');

  const feePerTicket = Math.max(0, Number.parseInt(settings.service_fee_per_ticket, 10) || 0);
  const bookingMinutes = Math.max(5, Number.parseInt(settings.booking_minutes, 10) || 30);
  const provider = settings.payment_mode === 'crocopay' ? 'crocopay' : 'direct_transfer';

  return transaction(db, () => {
    expireOrdersInTx(db, nowIso);
    const seatRows = [];
    const unavailable = [];
    for (const key of keys) {
      const row = db.prepare('SELECT * FROM event_seats WHERE event_id = ? AND seat_key = ?').get(eventId, key);
      if (!row || row.status !== 'free') unavailable.push(key);
      else seatRows.push(row);
    }
    if (unavailable.length > 0) throw new ConflictError(unavailable);

    const subtotal = seatRows.reduce((sum, row) => sum + row.price_kzt, 0);
    const fee = feePerTicket * seatRows.length;
    const total = subtotal + fee;
    const token = randomToken(16);
    const holdExpires = new Date(new Date(nowIso).getTime() + bookingMinutes * 60 * 1000).toISOString();
    const info = db
      .prepare(
        `INSERT INTO orders (public_token, event_id, buyer_name, phone, email, status, subtotal_kzt, fee_kzt, total_kzt,
          locale, payment_provider, hold_expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, 'pending_payment', ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(token, eventId, buyer.name, buyer.phone, buyer.email, subtotal, fee, total, locale, provider, holdExpires, nowIso);
    const orderId = Number(info.lastInsertRowid);
    for (const row of seatRows) {
      const update = db
        .prepare("UPDATE event_seats SET status = 'held', order_id = ?, updated_at = ? WHERE event_id = ? AND seat_key = ? AND status = 'free'")
        .run(orderId, nowIso, eventId, row.seat_key);
      if (update.changes !== 1) throw new ConflictError([row.seat_key]);
      db.prepare(
        'INSERT INTO order_seats (order_id, event_id, seat_key, sector, row_index, row_label, seat_number, category_code, price_kzt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(orderId, eventId, row.seat_key, row.sector || 'Зал', row.row_index, row.row_label, row.seat_number, row.category_code, row.price_kzt);
    }
    audit(db, 'order_created', { orderId, details: { eventId, seats: keys, total } });
    return db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  });
}

function getOrderByToken(db, token) {
  return db.prepare('SELECT * FROM orders WHERE public_token = ?').get(token);
}

function getOrderSeats(db, orderId) {
  return db.prepare('SELECT * FROM order_seats WHERE order_id = ? ORDER BY row_index, seat_number').all(orderId);
}

function getTickets(db, orderId) {
  return db.prepare('SELECT * FROM tickets WHERE order_id = ? ORDER BY id').all(orderId);
}

function confirmOrder(db, orderId, { actor = 'admin', nowIso = new Date().toISOString() } = {}) {
  return transaction(db, () => {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!order) throw new OrderError('not_found');
    if (order.status === 'confirmed') return { ok: true, already: true };
    if (!['pending_payment', 'awaiting_review'].includes(order.status)) throw new OrderError('bad_status');
    const seats = db.prepare('SELECT * FROM order_seats WHERE order_id = ?').all(orderId);
    const update = db
      .prepare("UPDATE event_seats SET status = 'sold', updated_at = ? WHERE order_id = ? AND status = 'held'")
      .run(nowIso, orderId);
    if (update.changes !== seats.length) throw new OrderError('seat_state_conflict');
    db.prepare("UPDATE orders SET status = 'confirmed', confirmed_at = ? WHERE id = ?").run(nowIso, orderId);
    for (const seat of seats) {
      db.prepare('INSERT OR IGNORE INTO tickets (order_id, seat_key, ticket_token, issued_at) VALUES (?, ?, ?, ?)').run(
        orderId,
        seat.seat_key,
        randomToken(16),
        nowIso,
      );
    }
    audit(db, 'order_confirmed', { actor, orderId });
    return { ok: true };
  });
}

function rejectOrder(db, orderId, reason, { actor = 'admin', nowIso = new Date().toISOString() } = {}) {
  return transaction(db, () => {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!order) throw new OrderError('not_found');
    if (!['pending_payment', 'awaiting_review'].includes(order.status)) throw new OrderError('bad_status');
    db.prepare("UPDATE event_seats SET status = 'free', order_id = NULL, updated_at = ? WHERE order_id = ? AND status = 'held'").run(
      nowIso,
      orderId,
    );
    db.prepare("UPDATE orders SET status = 'rejected', reject_reason = ? WHERE id = ?").run(reason || '', orderId);
    audit(db, 'order_rejected', { actor, orderId, details: { reason: reason || '' } });
    return { ok: true };
  });
}

function attachReceipt(db, order, filename, { settings, nowIso = new Date().toISOString() } = {}) {
  return transaction(db, () => {
    const fresh = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
    if (!fresh) throw new OrderError('not_found');
    if (!['pending_payment', 'awaiting_review'].includes(fresh.status)) throw new OrderError('bad_status');
    const hours = Math.max(1, Number.parseInt(settings.receipt_hold_hours, 10) || 24);
    const holdExpires = new Date(new Date(nowIso).getTime() + hours * 3600 * 1000).toISOString();
    db.prepare(
      "UPDATE orders SET status = 'awaiting_review', receipt_path = ?, receipt_uploaded_at = ?, hold_expires_at = ? WHERE id = ?",
    ).run(filename, nowIso, holdExpires, order.id);
    audit(db, 'receipt_uploaded', { orderId: order.id, details: { filename } });
    return db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
  });
}

function toggleSeatBlock(db, eventId, seatKey, nowIso = new Date().toISOString()) {
  return transaction(db, () => {
    const seat = db.prepare('SELECT * FROM event_seats WHERE event_id = ? AND seat_key = ?').get(eventId, seatKey);
    if (!seat) throw new OrderError('seat_not_found');
    if (seat.status === 'free') {
      db.prepare("UPDATE event_seats SET status = 'blocked', updated_at = ? WHERE event_id = ? AND seat_key = ? AND status = 'free'").run(
        nowIso,
        eventId,
        seatKey,
      );
      return { ok: true, status: 'blocked' };
    }
    if (seat.status === 'blocked') {
      db.prepare("UPDATE event_seats SET status = 'free', updated_at = ? WHERE event_id = ? AND seat_key = ? AND status = 'blocked'").run(
        nowIso,
        eventId,
        seatKey,
      );
      return { ok: true, status: 'free' };
    }
    throw new OrderError('seat_locked');
  });
}

module.exports = {
  ConflictError,
  OrderError,
  expireOrders,
  expireOrderIfNeeded,
  getEventSeats,
  createOrder,
  getOrderByToken,
  getOrderSeats,
  getTickets,
  confirmOrder,
  rejectOrder,
  attachReceipt,
  toggleSeatBlock,
};
