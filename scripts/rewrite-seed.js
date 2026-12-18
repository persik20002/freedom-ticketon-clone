const fs = require('fs');
const p = 'src/seed.js';
let s = fs.readFileSync(p, 'utf8');
const start = s.indexOf('const CATEGORY_NAMES = {');
const end = s.indexOf('const EVENTS = [');
if (start < 0 || end < 0) throw new Error('markers not found');
const newBlock = `const CATEGORY_NAMES = {
  parter_premium: { ru: 'Партер Премиум', kk: 'Партер Премиум', en: 'Stalls Premium' },
  parter: { ru: 'Партер', kk: 'Партер', en: 'Stalls' },
  balcony: { ru: 'Балкон 1', kk: 'Балкон 1', en: 'Balcony 1' },
  balcony2: { ru: 'Балкон 2', kk: 'Балкон 2', en: 'Balcony 2' },
  vip: { ru: 'VIP', kk: 'VIP', en: 'VIP' },
  standard: { ru: 'Стандарт', kk: 'Стандарт', en: 'Standard' },
  fan: { ru: 'Танцпол', kk: 'Би алаңы', en: 'Dance floor' },
  sector1: { ru: 'Сектор 1', kk: '1 сектор', en: 'Sector 1' },
  sector2: { ru: 'Сектор 2', kk: '2 сектор', en: 'Sector 2' },
  sector3: { ru: 'Сектор 3', kk: '3 сектор', en: 'Sector 3' },
  sector4: { ru: 'Сектор 4', kk: '4 сектор', en: 'Sector 4' },
};

// Hall schemes per category, based on TicketON's real layouts:
// theatre — stalls + two tiers of boxes + VIP box; cinema — rows with VIP rows;
// humour — small 100-seat hall; sport — 4 sectors around the arena + VIP;
// concert — stalls + balcony + dance floor (fan zone) + VIP.
const LAYOUTS = {
  theatre: {
    cats: { parter_premium: 18000, parter: 12000, balcony: 8000, balcony2: 6000, vip: 30000 },
    rows: [
      ...Array.from({ length: 8 }, (_, i) => ({ sector: 'Партер', row: i + 1, label: 'Ряд ' + (i + 1), seats: 14, cat: i < 3 ? 'parter_premium' : 'parter' })),
      ...Array.from({ length: 6 }, (_, b) => Array.from({ length: 2 }, (_, r) => ({ sector: 'Балкон 1 Ложа ' + (b + 1), row: 100 + b * 2 + r + 1, label: 'Ряд ' + (r + 1), seats: 6, cat: 'balcony' }))).flat(),
      ...Array.from({ length: 6 }, (_, b) => Array.from({ length: 2 }, (_, r) => ({ sector: 'Балкон 2 Ложа ' + (b + 1), row: 200 + b * 2 + r + 1, label: 'Ряд ' + (r + 1), seats: 6, cat: 'balcony2' }))).flat(),
      { sector: 'VIP', row: 300, label: 'Ряд 1', seats: 8, cat: 'vip' },
    ],
  },
  cinema: {
    cats: { standard: 2000, vip: 3500 },
    rows: Array.from({ length: 10 }, (_, i) => ({ sector: 'Зал', row: i + 1, label: 'Ряд ' + (i + 1), seats: 16, cat: i < 8 ? 'standard' : 'vip' })),
  },
  humour: {
    cats: { vip: 15000, parter: 10000, balcony: 6000 },
    rows: Array.from({ length: 10 }, (_, i) => ({ sector: 'Зал', row: i + 1, label: 'Ряд ' + (i + 1), seats: 10, cat: i < 2 ? 'vip' : i < 6 ? 'parter' : 'balcony' })),
  },
  sport: {
    cats: { sector1: 3000, sector2: 4000, sector3: 4000, sector4: 3000, vip: 8000 },
    rows: [
      ...Array.from({ length: 4 }, (_, s) => Array.from({ length: 8 }, (_, r) => ({ sector: 'Сектор ' + (s + 1), row: s * 8 + r + 1, label: 'Ряд ' + (r + 1), seats: 12, cat: 'sector' + (s + 1) }))).flat(),
      ...Array.from({ length: 2 }, (_, r) => ({ sector: 'VIP', row: 100 + r, label: 'Ряд ' + (r + 1), seats: 10, cat: 'vip' })),
    ],
  },
  concert: {
    cats: { parter_premium: 18000, parter: 12000, balcony: 8000, fan: 3000, vip: 25000 },
    rows: [
      ...Array.from({ length: 10 }, (_, i) => ({ sector: 'Партер', row: i + 1, label: 'Ряд ' + (i + 1), seats: 16, cat: i < 3 ? 'parter_premium' : 'parter' })),
      ...Array.from({ length: 6 }, (_, i) => ({ sector: 'Балкон', row: 100 + i, label: 'Ряд ' + (i + 1), seats: 16, cat: 'balcony' })),
      ...Array.from({ length: 8 }, (_, i) => ({ sector: 'Танцпол', row: 200 + i, label: 'Ряд ' + (i + 1), seats: 20, cat: 'fan' })),
      ...Array.from({ length: 2 }, (_, i) => ({ sector: 'VIP', row: 300 + i, label: 'Ряд ' + (i + 1), seats: 10, cat: 'vip' })),
    ],
  },
};

// [city, name, address, hall, layout]
const VENUES = [
  ['almaty', 'Дворец Республики', 'пр. Достык, 56', 'Большой зал', 'concert'],
  ['almaty', 'Театр им. М. Лермонтова', 'ул. Толе би, 109', 'Основная сцена', 'theatre'],
  ['almaty', 'Almaty Theatre', 'пр. Аль-Фараби, 77/8', 'Большой зал', 'theatre'],
  ['almaty', 'Алматы Арена', 'Нуркент микрорайон, 7', 'Арена', 'sport'],
  ['almaty', 'ТЮЗ им. Г. Мусрепова', 'ул. Шаляпина, 15', 'Большая сцена', 'theatre'],
  ['almaty', 'Kinopark 11 IMAX Esentai', 'пр. Аль-Фараби, 77/8', 'IMAX', 'cinema'],
  ['almaty', 'Cinemax Dostyk', 'ул. Достык, 111', 'Зал 1', 'cinema'],
  ['almaty', 'Stand-up Club Almaty', 'ул. Кабанбай батыра, 58', 'Основной зал', 'humour'],
  ['astana', 'Kinopark 8 IMAX Sary-Arka', 'пр. Туран, 24', 'IMAX', 'cinema'],
  ['astana', 'Конгресс-холл', 'ул. Достык, 5', 'Большой зал', 'concert'],
  ['astana', 'Театр им. М. Горького', 'ул. Ж. Омарова, 5', 'Основная сцена', 'theatre'],
  ['astana', 'Барыс Арена', 'пр. Туран, 57', 'Арена', 'sport'],
  ['astana', 'Stand-up Hall Astana', 'ул. Достык, 5', 'Основной зал', 'humour'],
  ['shymkent', 'Театр им. С. Сейфуллина', 'пл. Аль-Фараби, 1', 'Основная сцена', 'theatre'],
  ['shymkent', 'Концертный зал «Шымкент»', 'пр. Тауке хана, 24', 'Зал', 'concert'],
  ['karaganda', 'Театр им. К. Станиславского', 'пр. Бухар-жырау, 32', 'Основная сцена', 'theatre'],
  ['karaganda', 'Stand-up Hall Karaganda', 'пр. Бухар-жырау, 32', 'Основной зал', 'humour'],
  ['aktobe', 'Театр драмы им. Т. Ахтанова', 'ул. Братьев Жубановых, 231', 'Основная сцена', 'theatre'],
  ['atyrau', 'Театр им. М. Махатаева', 'ул. Азаттык, 16', 'Основная сцена', 'theatre'],
  ['kyzylorda', 'Дворец культуры им. А. Токмаганбетова', 'ул. Желтоксан, 1', 'Большой зал', 'concert'],
  ['taraz', 'Дворец культуры «Салтанат»', 'ул. Толе би, 77', 'Большой зал', 'theatre'],
  ['pavlodar', 'Театр им. А. П. Чехова', 'ул. Ломова, 140', 'Основная сцена', 'theatre'],
  ['oskemen', 'Театр им. Жамбыла', 'ул. Казахстан, 109', 'Основная сцена', 'theatre'],
  ['petropavlovsk', 'Театр им. Н. Погодина', 'ул. Конституции, 1', 'Основная сцена', 'theatre'],
  ['uralsk', 'Театр им. А. Островского', 'ул. Дины Нурпеисовой, 17', 'Основная сцена', 'theatre'],
  ['temirtau', 'ДК «Металлург»', 'пр. Металлургов, 25', 'Большой зал', 'theatre'],
  ['kokshetau', 'Бурабай Арена', 'ул. Абылай хана, 1', 'Арена', 'sport'],
  ['zhanaozen', 'ДК «Мунайшы»', 'мкр. Шанырак, 1', 'Большой зал', 'theatre'],
  ['zhanaozen', 'Stand-up Hall Zhanaozen', 'мкр. Шанырак, 1', 'Основной зал', 'humour'],
];

`;
s = s.slice(0, start) + newBlock + s.slice(end);
// humour events -> dedicated humour venues
s = s.replace("slug: 'galym-kaliakbarov-stand-up-astana', category: 'humour', city: 'astana', venue: 'Конгресс-холл'", "slug: 'galym-kaliakbarov-stand-up-astana', category: 'humour', city: 'astana', venue: 'Stand-up Hall Astana'");
s = s.replace("slug: 'bolek-koncert-zhanaozen', category: 'humour', city: 'zhanaozen', venue: 'ДК «Мунайшы»'", "slug: 'bolek-koncert-zhanaozen', category: 'humour', city: 'zhanaozen', venue: 'Stand-up Hall Zhanaozen'");
s = s.replace("slug: 'stand-up-vecher-karaganda', category: 'humour', city: 'karaganda', venue: 'Театр им. К. Станиславского'", "slug: 'stand-up-vecher-karaganda', category: 'humour', city: 'karaganda', venue: 'Stand-up Hall Karaganda'");
// seeding loop
const loopStart = s.indexOf("    const venueIds = {};");
const loopEnd = s.indexOf("    db.exec('COMMIT');");
if (loopStart < 0 || loopEnd < 0) throw new Error('loop markers not found');
const newLoop = `    const venueIds = {};
    const insertVenue = db.prepare('INSERT INTO venues (city_id, name, address, hall_name, layout_type, created_at) VALUES (?, ?, ?, ?, ?, ?)');
    const insertVenueCat = db.prepare(
      'INSERT INTO venue_categories (venue_id, code, name_ru, name_kk, name_en, default_price) VALUES (?, ?, ?, ?, ?, ?)',
    );
    const insertRow = db.prepare('INSERT INTO hall_rows (venue_id, sector, row_index, row_label, seats, category_code) VALUES (?, ?, ?, ?, ?, ?)');
    for (const [city, name, address, hall, layout] of VENUES) {
      const layoutDef = LAYOUTS[layout] || LAYOUTS.theatre;
      const venueInfo = insertVenue.run(cityIds[city], name, address, hall, layout, nowIso);
      const venueId = Number(venueInfo.lastInsertRowid);
      venueIds[city + '|' + name] = venueId;
      for (const [code, price] of Object.entries(layoutDef.cats)) {
        const names = CATEGORY_NAMES[code];
        insertVenueCat.run(venueId, code, names.ru, names.kk, names.en, price);
      }
      for (const row of layoutDef.rows) {
        insertRow.run(venueId, row.sector, row.row, row.label, row.seats, row.cat);
      }
    }

    const insertEvent = db.prepare(
      \`INSERT INTO events (city_id, venue_id, slug, category, title_ru, title_kk, title_en, description_ru, description_kk,
        description_en, starts_at, poster_path, age_rating, duration, status, featured, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?)\`,
    );
    const insertPrice = db.prepare('INSERT INTO event_prices (event_id, category_code, price_kzt) VALUES (?, ?, ?)');
    const insertSeat = db.prepare(
      \`INSERT INTO event_seats (event_id, seat_key, sector, row_index, row_label, seat_number, category_code, price_kzt, status, order_id, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)\`,
    );
    const rowsByVenue = new Map();
    const catsByVenue = new Map();
    for (const event of EVENTS) {
      const venueId = venueIds[event.city + '|' + event.venue];
      if (!venueId) throw new Error(\`Seed: venue not found for \${event.slug}\`);
      const info = insertEvent.run(
        cityIds[event.city],
        venueId,
        event.slug,
        event.category,
        event.title_ru,
        event.title_kk,
        event.title_en,
        event.desc_ru,
        event.desc_kk,
        event.desc_en,
        new Date(event.starts).toISOString(),
        event.poster,
        event.age,
        event.duration,
        event.featured ? 1 : 0,
        nowIso,
      );
      const eventId = Number(info.lastInsertRowid);
      if (!catsByVenue.has(venueId)) {
        catsByVenue.set(venueId, db.prepare('SELECT code, default_price FROM venue_categories WHERE venue_id = ?').all(venueId));
      }
      const prices = {};
      for (const c of catsByVenue.get(venueId)) {
        prices[c.code] = event.prices[c.code] !== undefined ? event.prices[c.code] : c.default_price;
      }
      for (const [code, price] of Object.entries(prices)) {
        insertPrice.run(eventId, code, price);
      }
      if (!rowsByVenue.has(venueId)) {
        rowsByVenue.set(venueId, db.prepare('SELECT * FROM hall_rows WHERE venue_id = ? ORDER BY row_index').all(venueId));
      }
      const rand = mulberry32(hashString(event.slug));
      for (const row of rowsByVenue.get(venueId)) {
        const price = prices[row.category_code] ?? 0;
        for (let n = 1; n <= row.seats; n += 1) {
          const blockChance = row.row_index === 1 ? 0.12 : 0.24;
          const blocked = rand() < blockChance;
          insertSeat.run(
            eventId,
            \`r\${row.row_index}-s\${n}\`,
            row.sector,
            row.row_index,
            row.row_label,
            n,
            row.category_code,
            price,
            blocked ? 'blocked' : 'free',
            nowIso,
          );
        }
      }
    }
`;
s = s.slice(0, loopStart) + newLoop + s.slice(loopEnd);
fs.writeFileSync(p, s, 'utf8');
console.log('seed.js updated, len', s.length);
