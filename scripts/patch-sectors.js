'use strict';
const fs = require('fs');
function patch(file, pairs) {
  let s = fs.readFileSync(file, 'utf8');
  for (const [a, b] of pairs) {
    if (!s.includes(a)) {
      console.log('NOT FOUND in', file, ':', a.slice(0, 80));
      continue;
    }
    s = s.split(a).join(b);
  }
  fs.writeFileSync(file, s, 'utf8');
  console.log('patched', file);
}

patch('src/app.js', [
  [
    `function groupSeats(seats) {
  const rows = [];
  let current = null;
  for (const seat of seats) {
    if (!current || current.index !== seat.row_index) {
      current = { index: seat.row_index, label: seat.row_label, seats: [] };
      rows.push(current);
    }
    current.seats.push(seat);
  }
  return rows;
}`,
    `function groupSeats(seats) {
  const sectors = [];
  const bySector = new Map();
  for (const seat of seats) {
    const sectorName = seat.sector || 'Зал';
    let sector = bySector.get(sectorName);
    if (!sector) {
      sector = { name: sectorName, rows: [] };
      bySector.set(sectorName, sector);
      sectors.push(sector);
    }
    let row = sector.rows.find((r) => r.index === seat.row_index);
    if (!row) {
      row = { index: seat.row_index, label: seat.row_label, seats: [] };
      sector.rows.push(row);
    }
    row.seats.push(seat);
  }
  return sectors;
}`,
  ],
  [
    `SELECT e.*, v.name AS venue_name, v.address AS venue_address, v.hall_name,
          c.slug AS city_slug, c.name_ru AS city_name_ru, c.name_kk AS city_name_kk, c.name_en AS city_name_en
         FROM events e JOIN venues v ON v.id = e.venue_id JOIN cities c ON c.id = e.city_id WHERE e.slug = ?`,
    `SELECT e.*, v.name AS venue_name, v.address AS venue_address, v.hall_name, v.layout_type,
          c.slug AS city_slug, c.name_ru AS city_name_ru, c.name_kk AS city_name_kk, c.name_en AS city_name_en
         FROM events e JOIN venues v ON v.id = e.venue_id JOIN cities c ON c.id = e.city_id WHERE e.slug = ?`,
  ],
  [
    `SELECT e.*, v.name AS venue_name, v.address AS venue_address, v.hall_name,
          c.slug AS city_slug, c.name_ru AS city_name_ru, c.name_kk AS city_name_kk, c.name_en AS city_name_en
         FROM events e JOIN venues v ON v.id = e.venue_id JOIN cities c ON c.id = e.city_id WHERE e.id = ?`,
    `SELECT e.*, v.name AS venue_name, v.address AS venue_address, v.hall_name, v.layout_type,
          c.slug AS city_slug, c.name_ru AS city_name_ru, c.name_kk AS city_name_kk, c.name_en AS city_name_en
         FROM events e JOIN venues v ON v.id = e.venue_id JOIN cities c ON c.id = e.city_id WHERE e.id = ?`,
  ],
  [
    `'SELECT seat_key, row_index, row_label, seat_number, category_code, price_kzt, status FROM event_seats WHERE event_id = ? ORDER BY row_index, seat_number',
      )
      .all(raw.id);`,
    `'SELECT seat_key, sector, row_index, row_label, seat_number, category_code, price_kzt, status FROM event_seats WHERE event_id = ? ORDER BY row_index, seat_number',
      )
      .all(raw.id);`,
  ],
  [
    `      rows: groupSeats(seats),
      prices: eventPrices(raw.id, raw.venue_id, locale),`,
    `      sectors: groupSeats(seats),
      layoutType: raw.layout_type || 'standard',
      prices: eventPrices(raw.id, raw.venue_id, locale),`,
  ],
  [
    `      \`INSERT INTO event_seats (event_id, seat_key, row_index, row_label, seat_number, category_code, price_kzt, status, order_id, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'free', NULL, ?)\`,
    );
    for (const row of rows) {
      for (let n = 1; n <= row.seats; n += 1) {
        insertSeat.run(eventId, \`r\${row.row_index}-s\${n}\`, row.row_index, row.row_label, n, row.category_code, prices[row.category_code] || 0, now);
      }
    }`,
    `      \`INSERT INTO event_seats (event_id, seat_key, sector, row_index, row_label, seat_number, category_code, price_kzt, status, order_id, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'free', NULL, ?)\`,
    );
    for (const row of rows) {
      for (let n = 1; n <= row.seats; n += 1) {
        insertSeat.run(eventId, \`r\${row.row_index}-s\${n}\`, row.sector || 'Зал', row.row_index, row.row_label, n, row.category_code, prices[row.category_code] || 0, now);
      }
    }`,
  ],
  [
    `      .prepare('SELECT seat_key, row_index, row_label, seat_number, category_code, price_kzt, status FROM event_seats WHERE event_id = ? ORDER BY row_index, seat_number')
      .all(event.id);
    res.render('admin/event-edit', {
      title: 'Событие: ' + event.title_ru,
      admin: req.admin,
      venues: venuesWithDetails(),
      cities: db.prepare('SELECT * FROM cities ORDER BY sort, id').all(),
      event,
      prices,
      rows: groupSeats(seats),`,
    `      .prepare('SELECT seat_key, sector, row_index, row_label, seat_number, category_code, price_kzt, status FROM event_seats WHERE event_id = ? ORDER BY row_index, seat_number')
      .all(event.id);
    res.render('admin/event-edit', {
      title: 'Событие: ' + event.title_ru,
      admin: req.admin,
      venues: venuesWithDetails(),
      cities: db.prepare('SELECT * FROM cities ORDER BY sort, id').all(),
      event,
      prices,
      sectors: groupSeats(seats),`,
  ],
  [
    `      .prepare('SELECT seat_key, row_index, row_label, seat_number, category_code, price_kzt, status FROM event_seats WHERE event_id = ? ORDER BY row_index, seat_number')
      .all(event.id);
    const counts = seats.reduce((acc, s) => {`,
    `      .prepare('SELECT seat_key, sector, row_index, row_label, seat_number, category_code, price_kzt, status FROM event_seats WHERE event_id = ? ORDER BY row_index, seat_number')
      .all(event.id);
    const counts = seats.reduce((acc, s) => {`,
  ],
  [
    `      event,
      rows: groupSeats(seats),
      counts,`,
    `      event,
      sectors: groupSeats(seats),
      counts,`,
  ],
  [
    `      rowsText: venue.rows.map((r) => \`\${r.row_label}|\${r.seats}|\${r.category_code}\`).join('\\n'),`,
    `      rowsText: venue.rows.map((r) => \`\${r.sector || 'Зал'}|\${r.row_label}|\${r.seats}|\${r.category_code}\`).join('\\n'),`,
  ],
  [
    `if (!venue) return { categoriesText: 'parter|Партер|Партер|Stalls|15000\\nbalcony|Балкон|Балкон|Balcony|9000', rowsText: 'Ряд 1|12|parter\\nРяд 2|12|parter\\nРяд 3|12|balcony' };`,
    `if (!venue) return { categoriesText: 'parter|Партер|Партер|Stalls|15000\\nbalcony|Балкон|Балкон|Balcony|9000', rowsText: 'Зал|Ряд 1|12|parter\\nЗал|Ряд 2|12|parter\\nЗал|Ряд 3|12|balcony' };`,
  ],
  [
    `      const parts = text.split('|').map((x) => x.trim());
      if (parts.length < 3) throw new Error('Формат ряда: название|мест|код категории');
      const seats = Number.parseInt(parts[1], 10);
      if (!(seats >= 1 && seats <= 40)) throw new Error('Мест в ряду: от 1 до 40');
      if (!codes.has(parts[2])) throw new Error('Неизвестная категория: ' + parts[2]);
      index += 1;
      rows.push({ row_index: index, row_label: parts[0] || \`Ряд \${index}\`, seats, category_code: parts[2] });
    }
    if (!rows.length) throw new Error('Добавьте хотя бы один ряд');
    if (rows.length > 40) throw new Error('Слишком много рядов (максимум 40)');`,
    `      const parts = text.split('|').map((x) => x.trim());
      let sector = 'Зал';
      let label;
      let seatsRaw;
      let category;
      if (parts.length >= 4) {
        [sector, label, seatsRaw, category] = parts;
      } else if (parts.length === 3) {
        [label, seatsRaw, category] = parts;
      } else {
        throw new Error('Формат ряда: сектор|название|мест|код категории (или название|мест|код)');
      }
      const seats = Number.parseInt(seatsRaw, 10);
      if (!(seats >= 1 && seats <= 40)) throw new Error('Мест в ряду: от 1 до 40');
      if (!codes.has(category)) throw new Error('Неизвестная категория: ' + category);
      index += 1;
      rows.push({ sector: sector || 'Зал', row_index: index, row_label: label || \`Ряд \${index}\`, seats, category_code: category });
    }
    if (!rows.length) throw new Error('Добавьте хотя бы один ряд');
    if (rows.length > 80) throw new Error('Слишком много рядов (максимум 80)');`,
  ],
  [
    `    const oldRows = db.prepare('SELECT row_index, row_label, seats, category_code FROM hall_rows WHERE venue_id = ? ORDER BY row_index').all(id).map((r) => \`\${r.row_index}:\${r.row_label}:\${r.seats}:\${r.category_code}\`).join(',');`,
    `    const oldRows = db.prepare('SELECT sector, row_index, row_label, seats, category_code FROM hall_rows WHERE venue_id = ? ORDER BY row_index').all(id).map((r) => \`\${r.sector}:\${r.row_index}:\${r.row_label}:\${r.seats}:\${r.category_code}\`).join(',');`,
  ],
  [
    `    const newRows = data.rows.map((r) => \`\${r.row_index}:\${r.row_label}:\${r.seats}:\${r.category_code}\`).join(',');`,
    `    const newRows = data.rows.map((r) => \`\${r.sector}:\${r.row_index}:\${r.row_label}:\${r.seats}:\${r.category_code}\`).join(',');`,
  ],
  [
    `        db.prepare('INSERT INTO hall_rows (venue_id, row_index, row_label, seats, category_code) VALUES (?, ?, ?, ?, ?)').run(id, row.row_index, row.row_label, row.seats, row.category_code);`,
    `        db.prepare('INSERT INTO hall_rows (venue_id, sector, row_index, row_label, seats, category_code) VALUES (?, ?, ?, ?, ?, ?)').run(id, row.sector || 'Зал', row.row_index, row.row_label, row.seats, row.category_code);`,
  ],
  [
    `        db.prepare('INSERT INTO hall_rows (venue_id, row_index, row_label, seats, category_code) VALUES (?, ?, ?, ?, ?)').run(venueId, row.row_index, row.row_label, row.seats, row.category_code);`,
    `        db.prepare('INSERT INTO hall_rows (venue_id, sector, row_index, row_label, seats, category_code) VALUES (?, ?, ?, ?, ?, ?)').run(venueId, row.sector || 'Зал', row.row_index, row.row_label, row.seats, row.category_code);`,
  ],
]);

patch('src/domain.js', [
  [
    `        'INSERT INTO order_seats (order_id, event_id, seat_key, row_index, row_label, seat_number, category_code, price_kzt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(orderId, eventId, row.seat_key, row.row_index, row.row_label, row.seat_number, row.category_code, row.price_kzt);`,
    `        'INSERT INTO order_seats (order_id, event_id, seat_key, sector, row_index, row_label, seat_number, category_code, price_kzt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(orderId, eventId, row.seat_key, row.sector || 'Зал', row.row_index, row.row_label, row.seat_number, row.category_code, row.price_kzt);`,
  ],
]);
