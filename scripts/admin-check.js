const { makeTestApp, adminLogin } = require('../test/helpers');
const assert = require('node:assert/strict');
(async () => {
  const app = await makeTestApp();
  try {
    const login = await adminLogin(app.base);
    assert.ok(login.csrf);
    const pages = ['/admin', '/admin/orders', '/admin/events', '/admin/events/new', '/admin/events/1', '/admin/events/1/seats', '/admin/venues', '/admin/venues/new', '/admin/venues/1', '/admin/settings'];
    for (const p of pages) {
      const res = await fetch(app.base + p, { headers: { cookie: login.cookie } });
      const html = await res.text();
      assert.equal(res.status, 200, p + ' -> ' + res.status + ' ' + html.slice(0, 200));
    }
    console.log('all admin pages 200');
    // create venue
    const vform = new URLSearchParams({ _csrf: login.csrf, city_id: '1', name: 'Тестовая площадка', address: 'ул. Тестовая, 1', hall_name: 'Зал', categories: 'parter|Партер|Партер|Stalls|5000\nbalcony|Балкон|Балкон|Balcony|3000', rows: 'Ряд 1|8|parter\nРяд 2|8|balcony' });
    let res = await fetch(app.base + '/admin/venues', { method: 'POST', headers: { cookie: login.cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: vform, redirect: 'manual' });
    assert.equal(res.status, 302, 'venue create ' + res.status);
    const venue = app.db.prepare("SELECT * FROM venues WHERE name = 'Тестовая площадка'").get();
    assert.ok(venue);
    console.log('venue created', venue.id);
    // create event
    const eform = new URLSearchParams({ _csrf: login.csrf, city_id: '1', venue_id: String(venue.id), category: 'concerts', starts_at: '2027-02-01T19:00', title_ru: 'Тестовое событие', title_kk: 'Тест', title_en: 'Test event', description_ru: 'Описание', poster_path: '/img/posters/jaidarman.jpeg', age_rating: '12+', duration: '2 ч', status: 'published', price_parter: '6000', price_balcony: '4000' });
    res = await fetch(app.base + '/admin/events', { method: 'POST', headers: { cookie: login.cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: eform, redirect: 'manual' });
    assert.equal(res.status, 302, 'event create ' + res.status);
    const loc = res.headers.get('location');
    const id = loc.split('/').pop();
    const ev = app.db.prepare('SELECT * FROM events WHERE id = ?').get(Number(id));
    assert.ok(ev);
    assert.equal(ev.title_ru, 'Тестовое событие');
    const seats = app.db.prepare('SELECT COUNT(*) AS c FROM event_seats WHERE event_id = ?').get(ev.id).c;
    assert.equal(seats, 16);
    console.log('event created', ev.id, 'seats', seats);
    // edit event price
    const eform2 = new URLSearchParams(eform); eform2.set('price_parter', '7000'); eform2.set('title_ru', 'Тестовое событие 2');
    res = await fetch(app.base + '/admin/events/' + ev.id, { method: 'POST', headers: { cookie: login.cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: eform2, redirect: 'manual' });
    assert.equal(res.status, 302);
    assert.equal(app.db.prepare('SELECT price_kzt FROM event_prices WHERE event_id = ? AND category_code = ?').get(ev.id, 'parter').price_kzt, 7000);
    assert.equal(app.db.prepare('SELECT price_kzt FROM event_seats WHERE event_id = ? AND category_code = ? LIMIT 1').get(ev.id, 'parter').price_kzt, 7000);
    console.log('event edit ok');
    // settings update
    const sform = new URLSearchParams({ _csrf: login.csrf, service_fee_per_ticket: '149', payment_mode: 'direct_transfer', site_name: 'Тикетон' });
    res = await fetch(app.base + '/admin/settings', { method: 'POST', headers: { cookie: login.cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: sform, redirect: 'manual' });
    assert.equal(res.status, 302);
    assert.equal(app.db.prepare("SELECT value FROM settings WHERE key = 'service_fee_per_ticket'").get().value, '149');
    console.log('settings ok');
    // delete event + venue
    res = await fetch(app.base + '/admin/events/' + ev.id + '/delete', { method: 'POST', headers: { cookie: login.cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ _csrf: login.csrf }), redirect: 'manual' });
    assert.equal(res.status, 302);
    assert.equal(app.db.prepare('SELECT COUNT(*) AS c FROM events WHERE id = ?').get(ev.id).c, 0);
    res = await fetch(app.base + '/admin/venues/' + venue.id + '/delete', { method: 'POST', headers: { cookie: login.cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ _csrf: login.csrf }), redirect: 'manual' });
    assert.equal(res.status, 302);
    assert.equal(app.db.prepare('SELECT COUNT(*) AS c FROM venues WHERE id = ?').get(venue.id).c, 0);
    console.log('delete ok');
    console.log('ADMIN CHECK OK');
  } finally { await app.close(); }
})().catch(e => { console.error('ADMIN CHECK FAILED', e); process.exit(1); });


