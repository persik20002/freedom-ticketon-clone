'use strict';
const crypto = require('node:crypto');
const { randomToken, setSetting, getSetting } = require('./db');

const loginAttempts = new Map();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, expectedHex] = stored.split(':');
  const actual = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function ensureAdminPassword(db, defaultPassword) {
  if (!getSetting(db, 'admin_password_hash')) {
    setSetting(db, 'admin_password_hash', hashPassword(defaultPassword));
  }
}

function setAdminPassword(db, password) {
  if (!password || String(password).length < 6) throw new Error('Password must be at least 6 characters');
  setSetting(db, 'admin_password_hash', hashPassword(password));
}

function createSession(db, days = 7) {
  const token = randomToken(32);
  const csrf = randomToken(24);
  const id = randomToken(12);
  const now = new Date();
  const expires = new Date(now.getTime() + days * 24 * 3600 * 1000);
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  db.prepare(
    'INSERT INTO admin_sessions (id, token_hash, csrf_token, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(id, tokenHash, csrf, expires.toISOString(), now.toISOString());
  return { token, csrf, expiresAt: expires };
}

function getSession(db, token) {
  if (!token) return null;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const row = db.prepare('SELECT * FROM admin_sessions WHERE token_hash = ?').get(tokenHash);
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM admin_sessions WHERE id = ?').run(row.id);
    return null;
  }
  return row;
}

function deleteSession(db, token) {
  if (!token) return;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(tokenHash);
}

function adminMiddleware(db) {
  return (req, res, next) => {
    const session = getSession(db, req.cookies && req.cookies.admin_sid);
    if (!session) {
      if (req.path.startsWith('/api/')) return res.status(401).json({ ok: false, error: 'unauthorized' });
      return res.redirect('/admin/login');
    }
    req.admin = session;
    next();
  };
}

function csrfMiddleware(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  const token = req.get('x-csrf-token') || (req.body && req.body._csrf);
  if (!req.admin || !token || token !== req.admin.csrf_token) {
    return res.status(403).json({ ok: false, error: 'csrf' });
  }
  next();
}

function loginRateLimit(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip) || { fails: 0, lockedUntil: 0 };
  if (entry.lockedUntil && entry.lockedUntil > now) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.lockedUntil - now) / 1000) };
  }
  return { allowed: true, entry };
}

function recordLoginFailure(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip) || { fails: 0, lockedUntil: 0 };
  entry.fails += 1;
  if (entry.fails >= 5) {
    entry.lockedUntil = now + 15 * 60 * 1000;
    entry.fails = 0;
  }
  loginAttempts.set(ip, entry);
}

function recordLoginSuccess(ip) {
  loginAttempts.delete(ip);
}

module.exports = {
  hashPassword,
  verifyPassword,
  ensureAdminPassword,
  setAdminPassword,
  createSession,
  getSession,
  deleteSession,
  adminMiddleware,
  csrfMiddleware,
  loginRateLimit,
  recordLoginFailure,
  recordLoginSuccess,
};

// passwordless admin: auto-create a session when there is none
module.exports.adminMiddleware = function (db) {
  return (req, res, next) => {
    let session = getSession(db, req.cookies && req.cookies.admin_sid);
    if (!session) {
      const created = createSession(db, 7);
      res.cookie('admin_sid', created.token, {
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 7 * 24 * 3600 * 1000,
      });
      session = getSession(db, created.token);
    }
    req.admin = session;
    next();
  };
};
