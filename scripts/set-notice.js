const { openDb, setSetting } = require('../src/db');
const db = openDb('data/app.db');
setSetting(db, 'payment_unavailable_notice', 'Переведите точную сумму на карту ниже и загрузите чек об оплате.');
console.log('notice updated');
db.close();
