'use strict';
const config = require('./config');
const { openDb } = require('./db');
const { seedDatabase } = require('./seed');
const { createApp } = require('./app');
const domain = require('./domain');

const db = openDb(config.DB_PATH);
seedDatabase(db);
const app = createApp({ db, cfg: config });

const server = app.listen(config.PORT, config.HOST, () => {
  console.log(`Ticket site running: http://${config.HOST}:${config.PORT}/ru/`);
  console.log(`Admin panel: http://${config.HOST}:${config.PORT}/admin`);
  console.log(`Admin password: ${process.env.ADMIN_PASSWORD ? 'from ADMIN_PASSWORD env' : 'admin123 (change it!)'}`);
});

const timer = setInterval(() => {
  try {
    domain.expireOrders(db, new Date().toISOString());
  } catch (error) {
    console.error('[sweeper]', error.message);
  }
}, 60000);
timer.unref();

function shutdown() {
  clearInterval(timer);
  server.close(() => {
    try {
      db.close();
    } catch {
      /* ignore */
    }
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
