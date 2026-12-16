'use strict';
const config = require('../src/config');
const { openDb } = require('../src/db');
const { setAdminPassword } = require('../src/auth');

const password = process.argv[2];
if (!password) {
  console.error('Usage: npm run set-password -- <new-password>');
  process.exit(1);
}
const db = openDb(config.DB_PATH);
setAdminPassword(db, password);
db.close();
console.log('Admin password updated.');
