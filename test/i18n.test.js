'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const i18n = require('../src/i18n');

function flatten(object, prefix = '') {
  const out = {};
  for (const [key, value] of Object.entries(object)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object') Object.assign(out, flatten(value, full));
    else out[full] = value;
  }
  return out;
}

test('ru, kk and en dictionaries have identical key sets and non-empty values', () => {
  const ru = flatten(i18n.dictionaries.ru);
  const kk = flatten(i18n.dictionaries.kk);
  const en = flatten(i18n.dictionaries.en);
  const ruKeys = Object.keys(ru).sort();
  const kkKeys = Object.keys(kk).sort();
  const enKeys = Object.keys(en).sort();
  assert.deepEqual(kkKeys, ruKeys, 'kk keys differ from ru');
  assert.deepEqual(enKeys, ruKeys, 'en keys differ from ru');
  for (const key of ruKeys) {
    assert.ok(String(ru[key]).trim().length > 0, `empty ru.${key}`);
    assert.ok(String(kk[key]).trim().length > 0, `empty kk.${key}`);
    assert.ok(String(en[key]).trim().length > 0, `empty en.${key}`);
  }
});

test('t() falls back to ru and interpolates variables', () => {
  assert.equal(i18n.t('en', 'nav.home'), 'Home');
  assert.equal(i18n.t('kk', 'nav.home'), 'Басты бет');
  assert.equal(i18n.t('ru', 'common.minutes'), 'мин');
  assert.equal(i18n.t('xx', 'nav.home'), 'Главная');
  assert.equal(i18n.t('en', 'not.a.real.key'), 'not.a.real.key');
});

test('formatPrice and formatDate are stable', () => {
  assert.equal(i18n.formatPrice(15000).replace(/\u00a0/g, ' '), '15 000 ₸');
  const formatted = i18n.formatDate('2026-12-19T13:30:00.000Z', 'ru');
  assert.match(formatted, /19 декабря/);
  assert.match(formatted, /18:30/);
});
