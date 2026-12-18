'use strict';

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function seatEl(seat, x, y, r, fontSize) {
  const cls = ['seat', 'cat-' + seat.category_code, fontSize && fontSize < 8 ? 'seat-small' : '', seat.status !== 'free' ? 'seat-unavailable' : ''].filter(Boolean).join(' ');
  const label = `${seat.sector && seat.sector !== 'Зал' ? seat.sector + ', ' : ''}ряд ${seat.row_index}, место ${seat.seat_number}`;
  return `<g class="${cls}" data-key="${esc(seat.seat_key)}" data-sector="${esc(seat.sector || '')}" data-price="${seat.price_kzt}" data-category="${esc(seat.category_code)}" data-status="${esc(seat.status)}" data-row="${seat.row_index}" data-seat="${seat.seat_number}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"></circle>${fontSize ? `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}">${seat.seat_number}</text>` : ''}<title>${esc(label)}</title></g>`;
}

function stage(x, y, w, h, label) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(18, h / 2)}" class="stage-shape"></rect><text x="${x + w / 2}" y="${y + h / 2}" class="stage-label">${esc(label)}</text>`;
}

function screen(x, y, w, h, label) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" class="screen-shape"></rect><text x="${x + w / 2}" y="${y + h / 2}" class="stage-label">${esc(label)}</text>`;
}

function seatRows(sector) {
  return sector.rows.flatMap((row) => row.seats.map((seat) => ({ seat, row })));
}

function renderTheatre(sectors, labels) {
  const parts = [stage(330, 18, 340, 62, labels.stage)];
  for (const sector of sectors) {
    if (sector.name === 'Партер') {
      for (const row of sector.rows) {
        const y = 150 + (row.index - 1) * 34;
        for (const seat of row.seats) {
          const n = seat.seat_number;
          const left = n <= 7;
          const pos = left ? n : n - 7;
          const x = left ? 500 - (28 + (pos - 1) * 22) : 500 + (28 + (pos - 1) * 22);
          parts.push(seatEl(seat, x, y, 9, 8));
        }
      }
    } else if (sector.name.startsWith('Балкон')) {
      const tier = sector.name.includes('Балкон 1') ? 1 : 2;
      const boxNum = Number.parseInt(sector.name.replace(/.*Ложа\s*/, ''), 10) || 1;
      const R = tier === 1 ? 360 : 450;
      const angle = 30 + (boxNum - 1) * 24;
      const rad = (angle * Math.PI) / 180;
      const cx = 500 + R * Math.cos(rad);
      const cy = 170 + R * Math.sin(rad);
      const seats = seatRows(sector).map((x) => x.seat);
      let inner = `<rect x="-50" y="-23" width="100" height="46" rx="9" class="box-shape"></rect>`;
      seats.forEach((seat, i) => {
        const row = i < 6 ? -1 : 1;
        const col = i % 6;
        const sx = -35 + col * 14;
        const sy = row * 10;
        inner += seatEl(seat, sx, sy, 6.5, 6);
      });
      parts.push(`<g transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) rotate(${(angle - 90).toFixed(1)})">${inner}</g>`);
    } else if (sector.name === 'VIP') {
      const seats = seatRows(sector).map((x) => x.seat);
      let inner = `<rect x="-62" y="-22" width="124" height="44" rx="10" class="vip-box"></rect>`;
      seats.forEach((seat, i) => {
        inner += seatEl(seat, -49 + i * 14, 0, 7, 6);
      });
      parts.push(`<g transform="translate(500,706)">${inner}</g>`);
    }
  }
  return parts.join('');
}

function renderCinema(sectors, labels) {
  const parts = [screen(250, 20, 500, 52, labels.screen)];
  for (const sector of sectors) {
    for (const row of sector.rows) {
      for (const seat of row.seats) {
        const n = seat.seat_number;
        const y = 150 + (row.index - 1) * 46 + Math.pow(Math.abs(n - 8.5), 2) * 1.1;
        const x = 500 + (n - 8.5) * 38;
        parts.push(seatEl(seat, x, y, 11, 9));
      }
    }
  }
  return parts.join('');
}

function renderHumour(sectors, labels) {
  const parts = [stage(300, 18, 400, 60, labels.stage)];
  for (const sector of sectors) {
    const n = Number.parseInt(sector.name.replace(/\D/g, ''), 10) || 1;
    const col = (n - 1) % 5;
    const row = Math.floor((n - 1) / 5);
    const cx = 500 + (col - 2) * 170;
    const cy = 190 + row * 120;
    parts.push(`<circle cx="${cx}" cy="${cy}" r="26" class="table-circle"></circle><text x="${cx}" y="${cy}" class="table-label">${n}</text>`);
    const seats = seatRows(sector).map((x) => x.seat);
    const offsets = [[0, -38], [38, 0], [0, 38], [-38, 0]];
    seats.forEach((seat, i) => {
      const off = offsets[i % 4];
      parts.push(seatEl(seat, cx + off[0], cy + off[1], 9, 8));
    });
  }
  return parts.join('');
}

function renderSport(sectors, labels) {
  const parts = [
    `<ellipse cx="500" cy="400" rx="150" ry="95" class="arena-shape"></ellipse>`,
    `<text x="500" y="400" class="zone-label" style="font-size:16px;letter-spacing:.18em">${esc(labels.arena)}</text>`,
  ];
  const sectorAngles = { 'Сектор 1': [225, 315], 'Сектор 2': [-45, 45], 'Сектор 3': [45, 135], 'Сектор 4': [135, 225] };
  for (const sector of sectors) {
    if (sector.name === 'VIP') {
      for (const row of sector.rows) {
        const R = row.index === 100 ? 185 : 207;
        for (const seat of row.seats) {
          const angle = 250 + (seat.seat_number - 0.5) * (40 / 10);
          const rad = (angle * Math.PI) / 180;
          parts.push(seatEl(seat, 500 + R * Math.cos(rad), 400 + R * Math.sin(rad), 8, 7));
        }
      }
      continue;
    }
    const angles = sectorAngles[sector.name] || [225, 315];
    for (const row of sector.rows) {
      const ring = ((row.index - 1) % 8) + 1;
      const R = 235 + (ring - 1) * 18;
      for (const seat of row.seats) {
        const angle = angles[0] + (seat.seat_number - 0.5) * ((angles[1] - angles[0]) / 12);
        const rad = (angle * Math.PI) / 180;
        parts.push(seatEl(seat, 500 + R * Math.cos(rad), 400 + R * Math.sin(rad), 8.5, 7));
      }
    }
  }
  return parts.join('');
}

function renderConcert(sectors, labels) {
  const parts = [stage(300, 18, 400, 60, labels.stage)];
  for (const sector of sectors) {
    if (sector.name === 'VIP') {
      for (const row of sector.rows) {
        const y = row.index === 300 ? 104 : 128;
        for (const seat of row.seats) {
          const x = 500 + (seat.seat_number - 5.5) * 26;
          parts.push(seatEl(seat, x, y, 9, 8));
        }
      }
    } else if (sector.name === 'Партер') {
      for (const row of sector.rows) {
        const y = 168 + (row.index - 1) * 34;
        for (const seat of row.seats) {
          const n = seat.seat_number;
          const left = n <= 8;
          const pos = left ? n : n - 8;
          const x = left ? 500 - (30 + (pos - 1) * 24) : 500 + (30 + (pos - 1) * 24);
          parts.push(seatEl(seat, x, y, 10, 8));
        }
      }
    } else if (sector.name === 'Балкон') {
      for (const row of sector.rows) {
        const R = 470 + (row.index - 100) * 20;
        for (const seat of row.seats) {
          const angle = 35 + (seat.seat_number - 0.5) * (110 / 16);
          const rad = (angle * Math.PI) / 180;
          parts.push(seatEl(seat, 500 + R * Math.cos(rad), 100 + R * Math.sin(rad), 9, 8));
        }
      }
    } else if (sector.name === 'Танцпол') {
      parts.push(`<rect x="300" y="690" width="400" height="100" rx="18" class="fan-zone-shape"></rect><text x="500" y="706" class="zone-label">${esc(sector.name)}</text>`);
      for (const row of sector.rows) {
        const y = 722 + (row.index - 200) * 9;
        for (const seat of row.seats) {
          const x = 330 + (seat.seat_number - 1) * 18;
          parts.push(seatEl(seat, x, y, 4.5, 0));
        }
      }
    }
  }
  return parts.join('');
}

/**
 * Renders a clickable SVG hall scheme for the given layout type.
 * @param {{sectors: Array, layoutType: string, labels: {stage: string, arena: string, screen: string}}} options
 * @returns {string} SVG markup
 */
function renderSeatMapSvg({ sectors, layoutType, labels }) {
  let inner = '';
  if (layoutType === 'theatre') inner = renderTheatre(sectors, labels);
  else if (layoutType === 'cinema') inner = renderCinema(sectors, labels);
  else if (layoutType === 'humour') inner = renderHumour(sectors, labels);
  else if (layoutType === 'sport') inner = renderSport(sectors, labels);
  else if (layoutType === 'concert') inner = renderConcert(sectors, labels);
  else inner = renderTheatre(sectors, labels);
  return `<svg class="seat-map-svg" viewBox="0 0 1000 800" role="img" aria-label="${esc(labels.stage)}">${inner}</svg>`;
}

module.exports = { renderSeatMapSvg };
