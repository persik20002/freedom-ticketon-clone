'use strict';
const express = require('express');
const config = require('./config');
const { openDb } = require('./db');
const { seedDatabase } = require('./seed');
const { createApp } = require('./app');
const { mountDevPush } = require('./devpush');
const { mountOrderLookup } = require('./orderno');
const domain = require('./domain');

const db = openDb(config.DB_PATH);
seedDatabase(db);
const app = createApp({ db, cfg: config });

// outer app: push bridge, short order number lookup, then the real app
const outer = express();
outer.use(express.urlencoded({ extended: false }));
mountDevPush(outer);
mountOrderLookup(outer, db);
outer.use(app);

const httpServer = outer.listen(config.PORT, config.HOST, () => {
  console.log('Ticket site running: http://' + config.HOST + ':' + config.PORT + '/ru/');
  console.log('Admin panel: http://' + config.HOST + ':' + config.PORT + '/admin');
  console.log('Push bridge: ' + (process.env.DEV_PUSH_KEY ? 'enabled' : 'disabled'));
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
  httpServer.close(() => {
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
