'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT UNIQUE NOT NULL,
  name_ru TEXT NOT NULL,
  name_kk TEXT NOT NULL,
  name_en TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS venues (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  city_id INTEGER NOT NULL REFERENCES cities(id),
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  hall_name TEXT NOT NULL,
  layout_type TEXT NOT NULL DEFAULT 'standard',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS venue_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  venue_id INTEGER NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name_ru TEXT NOT NULL,
  name_kk TEXT NOT NULL,
  name_en TEXT NOT NULL,
  default_price INTEGER NOT NULL DEFAULT 0,
  UNIQUE(venue_id, code)
);
CREATE TABLE IF NOT EXISTS hall_rows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  venue_id INTEGER NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  sector TEXT NOT NULL DEFAULT 'Зал',
  row_index INTEGER NOT NULL,
  row_label TEXT NOT NULL,
  seats INTEGER NOT NULL,
  category_code TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  city_id INTEGER NOT NULL REFERENCES cities(id),
  venue_id INTEGER NOT NULL REFERENCES venues(id),
  slug TEXT UNIQUE NOT NULL,
  category TEXT NOT NULL,
  title_ru TEXT NOT NULL,
  title_kk TEXT,
  title_en TEXT,
  description_ru TEXT,
  description_kk TEXT,
  description_en TEXT,
  starts_at TEXT NOT NULL,
  poster_path TEXT,
  age_rating TEXT NOT NULL DEFAULT '0+',
  duration TEXT,
  status TEXT NOT NULL DEFAULT 'published',
  featured INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS event_prices (
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  category_code TEXT NOT NULL,
  price_kzt INTEGER NOT NULL,
  PRIMARY KEY(event_id, category_code)
);
CREATE TABLE IF NOT EXISTS event_seats (
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  seat_key TEXT NOT NULL,
  sector TEXT NOT NULL DEFAULT 'Зал',
  row_index INTEGER NOT NULL,
  row_label TEXT NOT NULL,
  seat_number INTEGER NOT NULL,
  category_code TEXT NOT NULL,
  price_kzt INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'free',
  order_id INTEGER,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(event_id, seat_key)
);
CREATE INDEX IF NOT EXISTS idx_event_seats_order ON event_seats(order_id);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  public_token TEXT UNIQUE NOT NULL,
  event_id INTEGER NOT NULL REFERENCES events(id),
  buyer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  status TEXT NOT NULL,
  subtotal_kzt INTEGER NOT NULL,
  fee_kzt INTEGER NOT NULL,
  total_kzt INTEGER NOT NULL,
  locale TEXT NOT NULL DEFAULT 'ru',
  payment_provider TEXT NOT NULL DEFAULT 'direct_transfer',
  provider_payment_url TEXT,
  hold_expires_at TEXT,
  receipt_path TEXT,
  receipt_uploaded_at TEXT,
  reject_reason TEXT,
  created_at TEXT NOT NULL,
  confirmed_at TEXT
);
CREATE TABLE IF NOT EXISTS order_seats (
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  event_id INTEGER NOT NULL,
  seat_key TEXT NOT NULL,
  sector TEXT NOT NULL DEFAULT 'Зал',
  row_index INTEGER NOT NULL,
  row_label TEXT NOT NULL,
  seat_number INTEGER NOT NULL,
  category_code TEXT NOT NULL,
  price_kzt INTEGER NOT NULL,
  PRIMARY KEY(order_id, seat_key)
);
CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  seat_key TEXT NOT NULL,
  ticket_token TEXT UNIQUE NOT NULL,
  issued_at TEXT NOT NULL,
  UNIQUE(order_id, seat_key)
);
CREATE TABLE IF NOT EXISTS admin_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT UNIQUE NOT NULL,
  csrf_token TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor TEXT,
  action TEXT NOT NULL,
  order_id INTEGER,
  details TEXT
);
CREATE TABLE IF NOT EXISTS webhook_receipts (
  sign TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  order_id INTEGER,
  created_at TEXT NOT NULL
);
`;

const DEFAULT_SETTINGS = {
  site_name: 'Freedom Ticketon',
  service_fee_per_ticket: '99',
  booking_minutes: '30',
  receipt_hold_hours: '24',
  payment_mode: 'direct_transfer',
  direct_card_number: '4400 0000 0000 0000',
  direct_card_holder: 'IVANOV IVAN',
  direct_bank_name: 'Kaspi Bank',
  payment_unavailable_notice:
    'Переведите точную сумму на карту ниже и загрузите чек об оплате.',
  support_phone: '+7 (771) 936-53-53',
  support_email: 'help@ticketon.kz',
  telegram_bot_token: '',
  telegram_chat_id: '',
  crocopay_client_id: '',
  crocopay_client_secret: '',
  site_base_url: '',
  legal_name: 'ТОО «Ticketon Events» (Тикетон Евентс)',
  legal_bin: '151040009124',
  legal_address: 'Республика Казахстан, г. Алматы, проспект Жибек Жолы, 135, блок 1',
  legal_iik: 'KZ07551A127018185KZT',
  legal_bank: 'АО «Фридом Банк Казахстан» | БИК KSNVKZKA',
  admin_password_hash: '',
};

function ensureColumn(db, table, column, ddl) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!columns.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}

function openDb(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  ensureColumn(db, 'venues', 'layout_type', "layout_type TEXT NOT NULL DEFAULT 'standard'");
  ensureColumn(db, 'hall_rows', 'sector', "sector TEXT NOT NULL DEFAULT 'Зал'");
  ensureColumn(db, 'event_seats', 'sector', "sector TEXT NOT NULL DEFAULT 'Зал'");
  ensureColumn(db, 'order_seats', 'sector', "sector TEXT NOT NULL DEFAULT 'Зал'");
  return db;
}

function getSettings(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const out = { ...DEFAULT_SETTINGS };
  for (const row of rows) out[row.key] = row.value;
  return out;
}

function getSetting(db, key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  if (row) return row.value;
  return Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, key) ? DEFAULT_SETTINGS[key] : undefined;
}

function setSetting(db, key, value) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run(key, String(value ?? ''));
}

function randomToken(bytes = 16) {
  return crypto.randomBytes(bytes).toString('hex');
}

function audit(db, action, { actor = 'system', orderId = null, details = null } = {}) {
  db.prepare('INSERT INTO audit_log (at, actor, action, order_id, details) VALUES (?, ?, ?, ?, ?)').run(
    new Date().toISOString(),
    actor,
    action,
    orderId,
    details == null ? null : JSON.stringify(details),
  );
}

function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore rollback failure */
    }
    throw error;
  }
}

module.exports = {
  SCHEMA,
  DEFAULT_SETTINGS,
  openDb,
  getSettings,
  getSetting,
  setSetting,
  randomToken,
  audit,
  transaction,
};
