const { makeTestApp, adminLogin, PNG_1X1 } = require('../test/helpers');
const domain = require('../src/domain');
const { getSettings } = require('../src/db');
(async () => {
  const app = await makeTestApp();
  try {
    const event = app.db.prepare("SELECT * FROM events WHERE slug LIKE 'romeo%'").get();
    const seatKey = app.db.prepare("SELECT seat_key FROM event_seats WHERE event_id = ? AND status = 'free' LIMIT 1").get(event.id).seat_key;
    const order = domain.createOrder(app.db, { eventId: event.id, seatKeys: [seatKey], buyer: { name: 'Test', phone: '+7 700 000 00 00', email: 't@example.com' }, locale: 'ru', settings: getSettings(app.db) });
    domain.confirmOrder(app.db, order.id);
    const html = await (await fetch(app.base + '/ru/ticket/' + order.public_token)).text();
    console.log('ticket has localized category:', html.includes('Партер'));
    console.log('romeo age in DB:', event.age_rating);
  } finally { await app.close(); }
})();
