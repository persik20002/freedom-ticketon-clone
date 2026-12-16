'use strict';
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

module.exports = {
  ROOT,
  PORT: Number(process.env.PORT || 3000),
  HOST: process.env.HOST || '127.0.0.1',
  DB_PATH: process.env.DB_PATH || path.join(ROOT, 'data', 'app.db'),
  UPLOAD_DIR: process.env.UPLOAD_DIR || path.join(ROOT, 'data', 'uploads'),
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'admin123',
  BASE_URL: process.env.BASE_URL || '',
  SESSION_DAYS: 7,
  RECEIPT_MAX_BYTES: 5 * 1024 * 1024,
  LOCALES: ['ru', 'kk', 'en'],
  DEFAULT_LOCALE: 'ru',
};
