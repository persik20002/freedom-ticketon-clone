const { openDb, setSetting } = require('../src/db');
const db = openDb('data/app.db');
setSetting(db, 'site_name', 'Freedom Ticketon');
console.log('site_name =', db.prepare("SELECT value FROM settings WHERE key='site_name'").get().value);
db.close();
