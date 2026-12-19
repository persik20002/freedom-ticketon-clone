'use strict';
const fs = require('node:fs');
const path = require('node:path');

const LOCALES = ['ru', 'kk', 'en'];
const dictionaries = {};

for (const locale of LOCALES) {
  const file = path.join(__dirname, '..', 'locales', `${locale}.json`);
  try {
    dictionaries[locale] = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    dictionaries[locale] = {};
  }
}

function lookup(locale, key) {
  const parts = key.split('.');
  for (const loc of [locale, 'ru']) {
    let node = dictionaries[loc];
    let found = true;
    for (const part of parts) {
      if (node && typeof node === 'object' && Object.prototype.hasOwnProperty.call(node, part)) {
        node = node[part];
      } else {
        found = false;
        break;
      }
    }
    if (found && typeof node === 'string') return node;
  }
  return key;
}

function t(locale, key, vars) {
  let text = lookup(locale, key);
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
}

const INTL_LOCALE = { ru: 'ru-RU', kk: 'kk-KZ', en: 'en-US' };

function formatDate(iso, locale, withTime = true) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const options = {
    timeZone: 'Asia/Almaty',
    day: 'numeric',
    month: 'long',
    weekday: 'short',
  };
  if (withTime) {
    options.hour = '2-digit';
    options.minute = '2-digit';
  }
  try {
    return new Intl.DateTimeFormat(INTL_LOCALE[locale] || 'ru-RU', options).format(date);
  } catch {
    return new Intl.DateTimeFormat('ru-RU', options).format(date);
  }
}

function formatDateLong(iso, locale) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const options = { timeZone: 'Asia/Almaty', day: 'numeric', month: 'long', weekday: 'long' };
  try {
    return new Intl.DateTimeFormat(INTL_LOCALE[locale] || 'ru-RU', options).format(date);
  } catch {
    return new Intl.DateTimeFormat('ru-RU', options).format(date);
  }
}

function formatPrice(value) {
  return `${new Intl.NumberFormat('ru-RU').format(Number(value) || 0)} ₸`;
}

function categoryList(locale) {
  const ids = ['cinema', 'theatre', 'concerts', 'humour', 'sport'];
  return ids.map((id) => ({
    id,
    name: lookup(locale, `categories.${id}`),
  }));
}

module.exports = { LOCALES, dictionaries, t, formatDate, formatDateLong, formatPrice, categoryList };
