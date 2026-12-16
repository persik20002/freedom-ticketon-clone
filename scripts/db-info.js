const { openDb } = require('../src/db');
const db = openDb('data/app.db');
console.log('events', db.prepare('SELECT COUNT(*) AS c FROM events').get().c);
console.log('orders', db.prepare('SELECT COUNT(*) AS c FROM orders').get().c);
console.log('venues', db.prepare('SELECT COUNT(*) AS c FROM venues').get().c);
console.log('cities', db.prepare('SELECT COUNT(*) AS c FROM cities').get().c);
console.log('admin hash set', Boolean(db.prepare("SELECT value FROM settings WHERE key = 'admin_password_hash'").get().value));
console.log('payment_mode', db.prepare("SELECT value FROM settings WHERE key = 'payment_mode'").get().value);
db.close();

