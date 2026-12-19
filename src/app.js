'use strict';
const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const cookieParser = require('cookie-parser');
const multer = require('multer');
const QRCode = require('qrcode');
const config = require('./config');
const { getSettings, setSetting, randomToken, audit } = require('./db');
const domain = require('./domain');
const auth = require('./auth');
const i18n = require('./i18n');
const { notifyTelegram } = require('./notify');
const { createCrocopayPaymentLink, verifyCrocopayWebhook } = require('./payments');
const { renderSeatMapSvg } = require('./seatmap-svg');

const LEGAL_DOCS = ['offer', 'privacy', 'refund', 'reseller', 'buyer-resale'];
const LOCALE_RE = '(ru|kk|en)';

function detectReceiptType(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'png';
  if (buffer.length >= 12 && buffer.slice(0, 4).toString() === 'RIFF' && buffer.slice(8, 12).toString() === 'WEBP') return 'webp';
  if (buffer.length >= 4 && buffer.slice(0, 4).toString() === '%PDF') return 'pdf';
  return null;
}

function parseSeats(value) {
  return String(value || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^r\d+-s\d+$/.test(s))
    .slice(0, 10);
}

function groupSeats(seats) {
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
}

function toAlmatyInput(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() + 5 * 3600 * 1000).toISOString().slice(0, 16);
}

function fromAlmatyInput(value) {
  const text = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) return null;
  const date = new Date(text.slice(0, 16) + ':00+05:00');
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const TRANSLIT = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', ә: 'a', ғ: 'g', қ: 'q', ң: 'n', ө: 'o', ұ: 'u', ү: 'u', һ: 'h', і: 'i',
};

function slugify(value) {
  const text = String(value || '')
    .toLowerCase()
    .split('')
    .map((ch) => (TRANSLIT[ch] !== undefined ? TRANSLIT[ch] : ch))
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70);
  return text || 'event';
}

function createApp({ db, cfg = config, clock = () => new Date().toISOString() } = {}) {
  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.join(cfg.ROOT, 'src', 'views'));
  app.disable('x-powered-by');
  app.use(express.urlencoded({ extended: false }));
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use('/css', express.static(path.join(cfg.ROOT, 'public', 'css')));
  app.use('/js', express.static(path.join(cfg.ROOT, 'public', 'js')));
  app.use('/img', express.static(path.join(cfg.ROOT, 'public', 'img')));
  app.use('/fonts', express.static(path.join(cfg.ROOT, 'public', 'fonts')));

  const nowIso = () => clock();
  const settings = () => getSettings(db);
  const receiptsDir = path.join(cfg.UPLOAD_DIR, 'receipts');
  fs.mkdirSync(receiptsDir, { recursive: true });
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: cfg.RECEIPT_MAX_BYTES, files: 1 } });
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  function baseUrl(req) {
    const s = settings();
    return (s.site_base_url || cfg.BASE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  }

  function baseLocals(req, locale) {
    const s = settings();
    const cities = db.prepare('SELECT * FROM cities ORDER BY sort, id').all();
    const pathNoLocale = req.path.replace(/^\/(ru|kk|en)(?=\/|$)/, '') || '/';
    const qs = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    return {
      locale,
      t: (key, vars) => i18n.t(locale, key, vars),
      cities,
      categories: i18n.categoryList(locale),
      settings: { site_name: s.site_name, support_phone: s.support_phone, support_email: s.support_email },
      url: (p) => '/' + locale + (p === '/' ? '/' : p),
      switchUrl: (l) => '/' + l + pathNoLocale + qs,
      formatDate: (iso, withTime = true) => i18n.formatDate(iso, locale, withTime),
      formatDateLong: (iso) => i18n.formatDateLong(iso, locale),
      formatPrice: (v) => i18n.formatPrice(v),
      currentPath: req.path,
      query: req.query || {},
      siteName: s.site_name,
    };
  }

  function renderLocale(req, res, view, data = {}, status = 200) {
    const locale = req.params.locale || 'ru';
    res.status(status).render(view, { ...baseLocals(req, locale), ...data });
  }

  function getEventBySlug(slug) {
    return db
      .prepare(
        `SELECT e.*, v.name AS venue_name, v.address AS venue_address, v.hall_name, v.layout_type,
          c.slug AS city_slug, c.name_ru AS city_name_ru, c.name_kk AS city_name_kk, c.name_en AS city_name_en
         FROM events e JOIN venues v ON v.id = e.venue_id JOIN cities c ON c.id = e.city_id WHERE e.slug = ?`,
      )
      .get(slug);
  }

  function getEventById(id) {
    return db
      .prepare(
        `SELECT e.*, v.name AS venue_name, v.address AS venue_address, v.hall_name, v.layout_type,
          c.slug AS city_slug, c.name_ru AS city_name_ru, c.name_kk AS city_name_kk, c.name_en AS city_name_en
         FROM events e JOIN venues v ON v.id = e.venue_id JOIN cities c ON c.id = e.city_id WHERE e.id = ?`,
      )
      .get(id);
  }

  function localizedEvent(event, locale) {
    if (!event) return event;
    return {
      ...event,
      title: event['title_' + locale] || event.title_ru,
      description: event['description_' + locale] || event.description_ru,
      city_name: event['city_name_' + locale] || event.city_name_ru,
    };
  }

  function eventPrices(eventId, venueId, locale) {
    return db
      .prepare(
        `SELECT ep.category_code, ep.price_kzt, vc.name_ru, vc.name_kk, vc.name_en
         FROM event_prices ep JOIN venue_categories vc ON vc.venue_id = ? AND vc.code = ep.category_code
         WHERE ep.event_id = ? ORDER BY ep.price_kzt DESC`,
      )
      .all(venueId, eventId)
      .map((p) => ({ code: p.category_code, price: p.price_kzt, name: p['name_' + locale] || p.name_ru }));
  }

  // ───────────────────────────── public pages ─────────────────────────────

  app.get('/', (req, res) => res.redirect('/ru/'));

  app.get(`/:locale${LOCALE_RE}`, (req, res) => {
    const locale = req.params.locale;
    domain.expireOrders(db, nowIso());
    const citySlug = typeof req.query.city === 'string' ? req.query.city : '';
    const cat = typeof req.query.cat === 'string' ? req.query.cat : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const now = nowIso();
    const baseSelect = `SELECT e.*, v.name AS venue_name, v.address AS venue_address, v.hall_name, c.slug AS city_slug, c.name_${locale} AS city_name,
        (SELECT MIN(price_kzt) FROM event_prices ep WHERE ep.event_id = e.id) AS min_price
      FROM events e JOIN venues v ON v.id = e.venue_id JOIN cities c ON c.id = e.city_id
      WHERE e.status = 'published' AND e.starts_at >= ?`;
    const params = [now];
    let sql = baseSelect;
    if (citySlug) {
      sql += ' AND c.slug = ?';
      params.push(citySlug);
    }
    if (cat) {
      sql += ' AND e.category = ?';
      params.push(cat);
    }
    if (q) {
      sql += ' AND (e.title_ru LIKE ? OR e.title_kk LIKE ? OR e.title_en LIKE ?)';
      params.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    sql += ' ORDER BY e.featured DESC, e.starts_at ASC LIMIT 100';
    const events = db.prepare(sql).all(...params);
    const featured = db.prepare(baseSelect + ' AND e.featured = 1 ORDER BY e.starts_at ASC LIMIT 6').all(now);
    const sliderEvents = [...featured, ...events.filter((e) => !featured.some((f) => f.id === e.id))].slice(0, 9);
    const cityCounts = db
      .prepare(
        `SELECT c.slug, c.name_${locale} AS name, COUNT(e.id) AS cnt FROM cities c
         LEFT JOIN events e ON e.city_id = c.id AND e.status = 'published' AND e.starts_at >= ?
         GROUP BY c.id HAVING cnt > 0 ORDER BY cnt DESC, c.sort`,
      )
      .all(now);
    renderLocale(req, res, 'home', {
      title: '',
      events,
      featured,
      sliderEvents,
      cityCounts,
      filters: { city: citySlug, cat, q },
      pageScript: '/js/slider.js',
      bodyClass: 'page-home',
    });
  });

  app.get(`/:locale${LOCALE_RE}/events/:slug`, (req, res) => {
    const locale = req.params.locale;
    const raw = getEventBySlug(req.params.slug);
    if (!raw || raw.status !== 'published') {
      return renderLocale(req, res, '404', { title: i18n.t(locale, 'event.notFound'), bodyClass: 'page-404' }, 404);
    }
    domain.expireOrders(db, nowIso());
    const isPast = new Date(raw.starts_at).getTime() < new Date(nowIso()).getTime();
    const event = localizedEvent(raw, locale);
    const seats = db
      .prepare(
        'SELECT seat_key, sector, row_index, row_label, seat_number, category_code, price_kzt, status FROM event_seats WHERE event_id = ? ORDER BY row_index, seat_number',
      )
      .all(raw.id);
    const s = settings();
    const prices = eventPrices(raw.id, raw.venue_id, locale);
    const minPrice = prices.length ? Math.min(...prices.map((p) => p.price)) : 0;
    const dateLong = i18n.formatDateLong(raw.starts_at, locale);
    const sectors = groupSeats(seats);
    const layoutType = raw.layout_type || 'standard';
    const seatMapSvg = renderSeatMapSvg({
      sectors,
      layoutType,
      labels: {
        stage: i18n.t(locale, 'event.stage'),
        arena: i18n.t(locale, 'event.arena'),
        screen: i18n.t(locale, 'event.screen'),
      },
    });
    renderLocale(req, res, 'event', {
      title: event.title,
      event,
      sectors,
      layoutType,
      seatMapSvg,
      prices,
      minPrice,
      dateLong,
      feePerTicket: Math.max(0, Number.parseInt(s.service_fee_per_ticket, 10) || 0),
      categoryName: i18n.t(locale, 'categories.' + event.category),
      isPast,
      pageScript: '/js/seatmap.js',
      bodyClass: 'page-event',
    });
  });

  function loadCheckoutState(raw, seatKeys, locale) {
    const s = settings();
    const feePerTicket = Math.max(0, Number.parseInt(s.service_fee_per_ticket, 10) || 0);
    const seatRows = seatKeys.length
      ? db
          .prepare(
            `SELECT * FROM event_seats WHERE event_id = ? AND seat_key IN (${seatKeys.map(() => '?').join(',')}) ORDER BY row_index, seat_number`,
          )
          .all(raw.id, ...seatKeys)
      : [];
    return { s, feePerTicket, seatRows };
  }

  app.get(`/:locale${LOCALE_RE}/checkout`, (req, res) => {
    const locale = req.params.locale;
    const raw = getEventBySlug(String(req.query.event || ''));
    const seatKeys = parseSeats(req.query.seats);
    const form = { name: '', phone: '', email: '' };
    const eventClosed = raw && (raw.status !== 'published' || new Date(raw.starts_at).getTime() < new Date(nowIso()).getTime());
    if (raw && eventClosed) {
      return renderLocale(
        req,
        res,
        'checkout',
        {
          title: i18n.t(locale, 'checkout.title'),
          event: localizedEvent(raw, locale),
          seats: [],
          subtotal: 0,
          fee: 0,
          total: 0,
          feePerTicket: 0,
          error: i18n.t(locale, 'event.past'),
          form,
          seatKeysParam: seatKeys.join(','),
          bodyClass: 'page-checkout',
        },
        400,
      );
    }
    if (!raw || seatKeys.length === 0) {
      return renderLocale(
        req,
        res,
        'checkout',
        {
          title: i18n.t(locale, 'checkout.title'),
          event: raw ? localizedEvent(raw, locale) : null,
          seats: [],
          subtotal: 0,
          fee: 0,
          total: 0,
          feePerTicket: 0,
          error: i18n.t(locale, 'checkout.noSeatsText'),
          form,
          seatKeysParam: seatKeys.join(','),
          bodyClass: 'page-checkout',
        },
        400,
      );
    }
    domain.expireOrders(db, nowIso());
    const { feePerTicket, seatRows } = loadCheckoutState(raw, seatKeys, locale);
    const missing = seatKeys.filter((k) => !seatRows.some((s) => s.seat_key === k));
    const unavailable = seatRows.filter((s) => s.status !== 'free').map((s) => s.seat_key);
    const hasConflict = missing.length > 0 || unavailable.length > 0;
    const subtotal = hasConflict ? 0 : seatRows.reduce((sum, s) => sum + s.price_kzt, 0);
    const fee = feePerTicket * (hasConflict ? 0 : seatRows.length);
    renderLocale(
      req,
      res,
      'checkout',
      {
        title: i18n.t(locale, 'checkout.title'),
        event: localizedEvent(raw, locale),
        seats: seatRows,
        subtotal,
        fee,
        total: subtotal + fee,
        feePerTicket,
        error: hasConflict ? i18n.t(locale, 'checkout.error.seatTaken') : '',
        form,
        seatKeysParam: seatKeys.join(','),
        bodyClass: 'page-checkout',
      },
      hasConflict ? 409 : 200,
    );
  });

  app.post(`/:locale${LOCALE_RE}/checkout`, async (req, res, next) => {
    const locale = req.params.locale;
    const raw = getEventBySlug(String(req.body.event || ''));
    const seatKeys = parseSeats(req.body.seats);
    const name = String(req.body.name || '').trim().slice(0, 120);
    const phone = String(req.body.phone || '').trim().slice(0, 40);
    const email = String(req.body.email || '').trim().slice(0, 120);
    const agree = req.body.agree === 'on' || req.body.agree === '1';
    const form = { name, phone, email };

    const rerender = (error, status = 400) => {
      const { feePerTicket, seatRows } = raw ? loadCheckoutState(raw, seatKeys, locale) : { feePerTicket: 0, seatRows: [] };
      const subtotal = seatRows.filter((s) => s.status === 'free').reduce((sum, s) => sum + s.price_kzt, 0);
      const fee = feePerTicket * seatRows.filter((s) => s.status === 'free').length;
      renderLocale(
        req,
        res,
        'checkout',
        {
          title: i18n.t(locale, 'checkout.title'),
          event: raw ? localizedEvent(raw, locale) : null,
          seats: seatRows,
          subtotal,
          fee,
          total: subtotal + fee,
          feePerTicket,
          error,
          form,
          seatKeysParam: seatKeys.join(','),
          bodyClass: 'page-checkout',
        },
        status,
      );
    };

    if (!raw) return rerender(i18n.t(locale, 'checkout.error.generic'));
    if (raw.status !== 'published' || new Date(raw.starts_at).getTime() < new Date(nowIso()).getTime()) {
      return rerender(i18n.t(locale, 'event.past'));
    }
    if (seatKeys.length === 0) return rerender(i18n.t(locale, 'checkout.noSeatsText'));
    if (name.length < 2) return rerender(i18n.t(locale, 'checkout.error.name'));
    if (phone.replace(/\D/g, '').length < 10) return rerender(i18n.t(locale, 'checkout.error.phone'));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return rerender(i18n.t(locale, 'checkout.error.email'));
    if (!agree) return rerender(i18n.t(locale, 'checkout.error.agree'));

    let order;
    try {
      order = domain.createOrder(db, {
        eventId: raw.id,
        seatKeys,
        buyer: { name, phone, email },
        locale,
        settings: settings(),
        nowIso: nowIso(),
      });
    } catch (error) {
      if (error instanceof domain.ConflictError) return rerender(i18n.t(locale, 'checkout.error.seatTaken'), 409);
      if (error instanceof domain.OrderError) return rerender(i18n.t(locale, 'checkout.error.generic'));
      return next(error);
    }

    if (order.payment_provider === 'crocopay') {
      try {
        const link = await createCrocopayPaymentLink({ settings: settings(), order, baseUrl: baseUrl(req) });
        if (link.ok) {
          db.prepare('UPDATE orders SET provider_payment_url = ? WHERE id = ?').run(link.redirectUrl, order.id);
        } else {
          audit(db, 'crocopay_link_failed', { orderId: order.id, details: { error: link.error } });
        }
      } catch (error) {
        audit(db, 'crocopay_link_failed', { orderId: order.id, details: { error: error.message } });
      }
    }
    res.redirect(`/${locale}/payment/${order.public_token}`);
  });

  app.get(`/:locale${LOCALE_RE}/payment/:token`, (req, res) => {
    const locale = req.params.locale;
    let order = domain.getOrderByToken(db, req.params.token);
    if (!order) {
      return renderLocale(req, res, '404', { title: i18n.t(locale, 'payment.errorTitle'), bodyClass: 'page-404' }, 404);
    }
    order = domain.expireOrderIfNeeded(db, order, nowIso());
    if (order.status === 'confirmed') return res.redirect(`/${locale}/ticket/${order.public_token}`);
    const raw = getEventById(order.event_id);
    const event = localizedEvent(raw, locale);
    const seats = domain.getOrderSeats(db, order.id);
    const s = settings();
    const errorMap = {
      too_large: i18n.t(locale, 'payment.uploadErrorSize'),
      bad_type: i18n.t(locale, 'payment.uploadErrorType'),
      upload_failed: i18n.t(locale, 'payment.uploadError'),
      bad_status: i18n.t(locale, 'payment.expiredText'),
    };
    renderLocale(req, res, 'payment', {
      title: i18n.t(locale, 'payment.title'),
      order,
      event,
      seats,
      card: {
        number: s.direct_card_number,
        holder: s.direct_card_holder,
        bank: s.direct_bank_name,
        notice: s.payment_unavailable_notice,
        supportPhone: s.support_phone,
        supportEmail: s.support_email,
      },
      uploaded: req.query.uploaded === '1',
      errorText: errorMap[String(req.query.error || '')] || '',
      crocopayUrl: order.payment_provider === 'crocopay' ? order.provider_payment_url : null,
      pageScript: '/js/payment.js',
      bodyClass: 'page-payment',
    });
  });

  app.post(`/:locale${LOCALE_RE}/payment/:token/receipt`, (req, res) => {
    const locale = req.params.locale;
    const token = req.params.token;
    const fail = (code) => res.redirect(`/${locale}/payment/${token}?error=${code}`);
    upload.single('receipt')(req, res, (error) => {
      if (error) return fail(error.code === 'LIMIT_FILE_SIZE' ? 'too_large' : 'upload_failed');
      let order = domain.getOrderByToken(db, token);
      if (!order) {
        return renderLocale(req, res, '404', { title: i18n.t(locale, 'payment.errorTitle'), bodyClass: 'page-404' }, 404);
      }
      order = domain.expireOrderIfNeeded(db, order, nowIso());
      if (!['pending_payment', 'awaiting_review'].includes(order.status)) return fail('bad_status');
      if (!req.file || !req.file.buffer || req.file.buffer.length === 0) return fail('upload_failed');
      const ext = detectReceiptType(req.file.buffer);
      if (!ext) return fail('bad_type');
      const filename = `${randomToken(16)}.${ext}`;
      const fullPath = path.join(receiptsDir, filename);
      fs.writeFileSync(fullPath, req.file.buffer);
      try {
        domain.attachReceipt(db, order, filename, { settings: settings(), nowIso: nowIso() });
        const s = settings();
        const event = db.prepare('SELECT title_ru FROM events WHERE id = ?').get(order.event_id);
        const seats = domain
          .getOrderSeats(db, order.id)
          .map((x) => `${x.row_label}, место ${x.seat_number}`)
          .join('; ');
        notifyTelegram(s, {
          caption: `🧾 Новый чек\nЗаказ: ${order.public_token}\nСумма: ${order.total_kzt} ₸\nСобытие: ${event ? event.title_ru : ''}\nМеста: ${seats}\nПокупатель: ${order.buyer_name}, ${order.phone}`,
          photoPath: ['jpg', 'png', 'webp'].includes(ext) ? fullPath : null,
        });
        return res.redirect(`/${locale}/payment/${token}?uploaded=1`);
      } catch (attachError) {
        try {
          fs.unlinkSync(fullPath);
        } catch {
          /* ignore */
        }
        return fail(attachError instanceof domain.OrderError ? 'bad_status' : 'upload_failed');
      }
    });
  });

  app.get(
    `/:locale${LOCALE_RE}/ticket/:token`,
    wrap(async (req, res) => {
      const locale = req.params.locale;
      let order = domain.getOrderByToken(db, req.params.token);
      if (!order) {
        return renderLocale(req, res, '404', { title: i18n.t(locale, 'ticket.notFound'), bodyClass: 'page-404' }, 404);
      }
      order = domain.expireOrderIfNeeded(db, order, nowIso());
      if (order.status !== 'confirmed') {
        return renderLocale(req, res, 'ticket', {
          title: i18n.t(locale, 'ticket.title'),
          order,
          event: null,
          seats: domain.getOrderSeats(db, order.id),
          tickets: [],
          notConfirmed: true,
          bodyClass: 'page-ticket',
        });
      }
      const raw = getEventById(order.event_id);
      const event = localizedEvent(raw, locale);
      const seats = domain.getOrderSeats(db, order.id);
      const seatMap = Object.fromEntries(seats.map((s) => [s.seat_key, s]));
      const tickets = domain.getTickets(db, order.id);
      const catRows = db.prepare('SELECT code, name_ru, name_kk, name_en FROM venue_categories WHERE venue_id = ?').all(raw.venue_id);
      const catNames = Object.fromEntries(catRows.map((c) => [c.code, c['name_' + locale] || c.name_ru]));
      const base = baseUrl(req);
      const withQr = await Promise.all(
        tickets.map(async (ticket) => ({
          ...ticket,
          seat: seatMap[ticket.seat_key],
          qr: await QRCode.toDataURL(`${base}/${locale}/verify/${ticket.ticket_token}`, {
            width: 260,
            margin: 1,
            errorCorrectionLevel: 'M',
          }),
        })),
      );
      renderLocale(req, res, 'ticket', {
        title: i18n.t(locale, 'ticket.title'),
        order,
        event,
        seats,
        tickets: withQr,
        catNames,
        notConfirmed: false,
        bodyClass: 'page-ticket',
      });
    }),
  );

  app.get(`/:locale${LOCALE_RE}/verify/:ticketToken`, (req, res) => {
    const locale = req.params.locale;
    const ticket = db
      .prepare(
        `SELECT t.*, o.status AS order_status, o.public_token, o.buyer_name, e.title_ru, e.title_kk, e.title_en, e.starts_at,
           e.age_rating, e.duration, v.name AS venue_name, v.address AS venue_address,
           c.name_ru AS city_name_ru, c.name_kk AS city_name_kk, c.name_en AS city_name_en,
           os.sector, os.row_label, os.seat_number, os.category_code, os.price_kzt
         FROM tickets t JOIN orders o ON o.id = t.order_id JOIN events e ON e.id = o.event_id
         JOIN venues v ON v.id = e.venue_id JOIN cities c ON c.id = e.city_id
         JOIN order_seats os ON os.order_id = o.id AND os.seat_key = t.seat_key
         WHERE t.ticket_token = ?`,
      )
      .get(req.params.ticketToken);
    const valid = Boolean(ticket && ticket.order_status === 'confirmed');
    renderLocale(req, res, 'verify', {
      title: i18n.t(locale, 'ticket.verifyTitle'),
      valid,
      ticket: valid ? localizedEvent(ticket, locale) : null,
      seat: valid ? { sector: ticket.sector, row_label: ticket.row_label, seat_number: ticket.seat_number, category_code: ticket.category_code } : null,
      orderCode: valid ? ticket.public_token : '',
      bodyClass: 'page-verify',
    });
  });

  app.get(`/:locale${LOCALE_RE}/my`, (req, res) => {
    renderLocale(req, res, 'my', { title: i18n.t(req.params.locale, 'my.title'), error: '', bodyClass: 'page-my' });
  });

  app.post(`/:locale${LOCALE_RE}/my`, (req, res) => {
    const locale = req.params.locale;
    const code = String(req.body.code || '').trim();
    if (!code) {
      return renderLocale(req, res, 'my', { title: i18n.t(locale, 'my.title'), error: i18n.t(locale, 'my.notFound'), bodyClass: 'page-my' }, 400);
    }
    res.redirect(`/${locale}/ticket/${encodeURIComponent(code)}`);
  });

  app.get(`/:locale${LOCALE_RE}/legal/:doc`, (req, res) => {
    const locale = req.params.locale;
    const doc = req.params.doc;
    if (!LEGAL_DOCS.includes(doc)) {
      return renderLocale(req, res, '404', { title: i18n.t(locale, 'common.notFoundTitle'), bodyClass: 'page-404' }, 404);
    }
    const file = path.join(cfg.ROOT, 'content', 'legal', 'ru', `${doc}.html`);
    let content = '<p>Документ временно недоступен.</p>';
    try {
      content = fs.readFileSync(file, 'utf8');
    } catch {
      /* keep fallback */
    }
    renderLocale(req, res, 'legal', {
      title: i18n.t(locale, 'legal.' + doc.replace('-', '_') + '_title'),
      content,
      doc,
      bodyClass: 'page-legal',
    });
  });

  app.get(`/:locale${LOCALE_RE}/faq`, (req, res) => {
    renderLocale(req, res, 'faq', { title: i18n.t(req.params.locale, 'faq.title'), bodyClass: 'page-faq' });
  });

  app.get(`/:locale${LOCALE_RE}/contacts`, (req, res) => {
    renderLocale(req, res, 'contacts', { title: i18n.t(req.params.locale, 'contacts.title'), bodyClass: 'page-contacts' });
  });

  // ───────────────────────────── public API ─────────────────────────────

  app.get('/api/events/:id/seats', (req, res) => {
    const eventId = Number(req.params.id);
    const locale = ['ru', 'kk', 'en'].includes(String(req.query.locale)) ? String(req.query.locale) : 'ru';
    const event = db.prepare('SELECT id, venue_id FROM events WHERE id = ?').get(eventId);
    if (!event) return res.status(404).json({ ok: false, error: 'not_found' });
    const seats = domain.getEventSeats(db, eventId, nowIso());
    const s = settings();
    res.json({
      ok: true,
      eventId,
      feePerTicket: Math.max(0, Number.parseInt(s.service_fee_per_ticket, 10) || 0),
      seats,
      categories: eventPrices(eventId, event.venue_id, locale),
    });
  });

  app.post('/api/orders', (req, res) => {
    const body = req.body || {};
    const eventId = Number(body.eventId);
    const seatKeys = Array.isArray(body.seats) ? body.seats : parseSeats(body.seats);
    const name = String(body.name || '').trim();
    const phone = String(body.phone || '').trim();
    const email = String(body.email || '').trim();
    const locale = ['ru', 'kk', 'en'].includes(String(body.locale)) ? String(body.locale) : 'ru';
    if (!eventId || !seatKeys.length) return res.status(400).json({ ok: false, error: 'bad_request' });
    if (name.length < 2) return res.status(400).json({ ok: false, error: 'name' });
    if (phone.replace(/\D/g, '').length < 10) return res.status(400).json({ ok: false, error: 'phone' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ ok: false, error: 'email' });
    try {
      const order = domain.createOrder(db, {
        eventId,
        seatKeys,
        buyer: { name, phone, email },
        locale,
        settings: settings(),
        nowIso: nowIso(),
      });
      res.json({ ok: true, token: order.public_token, total: order.total_kzt });
    } catch (error) {
      if (error instanceof domain.ConflictError) {
        return res.status(409).json({ ok: false, error: 'seats_unavailable', seats: error.seats });
      }
      if (error instanceof domain.OrderError) return res.status(400).json({ ok: false, error: error.code });
      console.error(error);
      res.status(500).json({ ok: false, error: 'internal' });
    }
  });

  app.get('/api/orders/:token/status', (req, res) => {
    let order = domain.getOrderByToken(db, req.params.token);
    if (!order) return res.status(404).json({ ok: false, error: 'not_found' });
    order = domain.expireOrderIfNeeded(db, order, nowIso());
    res.json({ ok: true, status: order.status, total_kzt: order.total_kzt, hold_expires_at: order.hold_expires_at });
  });

  // ───────────────────────────── CrocoPay webhook ─────────────────────────────

  app.post('/webhooks/crocopay', (req, res) => {
    const s = settings();
    const token = String(req.query.order || '');
    const order = token ? domain.getOrderByToken(db, token) : null;
    if (!order) return res.status(404).send('order not found');
    if (order.payment_provider !== 'crocopay') {
      audit(db, 'crocopay_wrong_provider', { orderId: order.id });
      return res.status(409).send('order is not crocopay');
    }
    const body = req.body || {};
    if (!verifyCrocopayWebhook(s.crocopay_client_secret, body)) {
      audit(db, 'crocopay_bad_signature', { orderId: order.id });
      return res.status(403).send('invalid signature');
    }
    const total = Number(body.total);
    const amountOk = Number.isFinite(total) && (total === order.total_kzt || total === order.total_kzt * 100);
    if (!amountOk) {
      audit(db, 'crocopay_amount_mismatch', { orderId: order.id, details: { total: body.total, expected: order.total_kzt } });
      return res.status(409).send('amount mismatch');
    }
    const timestamp = Number(body.timestamp);
    const nowSec = Math.floor(new Date(nowIso()).getTime() / 1000);
    if (!Number.isFinite(timestamp) || Math.abs(nowSec - timestamp) > 15 * 60) {
      audit(db, 'crocopay_stale_callback', { orderId: order.id, details: { timestamp: body.timestamp } });
      return res.status(409).send('stale callback');
    }
    const sign = String(body.sign);
    const used = db.prepare('SELECT * FROM webhook_receipts WHERE sign = ?').get(sign);
    if (used && used.order_id !== order.id) {
      audit(db, 'crocopay_replayed_signature', { orderId: order.id, details: { usedFor: used.order_id } });
      return res.status(409).send('signature already used for another order');
    }
    if (!used) {
      db.prepare('INSERT INTO webhook_receipts (sign, provider, order_id, created_at) VALUES (?, ?, ?, ?)').run(sign, 'crocopay', order.id, nowIso());
    }
    try {
      domain.confirmOrder(db, order.id, { actor: 'crocopay', nowIso: nowIso() });
      audit(db, 'crocopay_paid', { orderId: order.id, details: { total: body.total } });
      res.status(200).send('OK');
    } catch (error) {
      audit(db, 'crocopay_confirm_failed', { orderId: order.id, details: { error: error.message } });
      res.status(409).send('cannot confirm');
    }
  });

  // ───────────────────────────── admin panel ─────────────────────────────

  const admin = express.Router();
  admin.use((req, res, next) => {
    res.locals.query = req.query || {};
    next();
  });

  admin.get('/login', (req, res) => {
    if (auth.getSession(db, req.cookies && req.cookies.admin_sid)) return res.redirect('/admin');
    res.render('admin/login', {
      title: 'Вход в админку',
      error: req.query.error === '1' ? 'Неверный пароль' : req.query.locked ? 'Слишком много попыток. Попробуйте через 15 минут.' : '',
    });
  });

  admin.post('/login', (req, res) => {
    const ip = req.ip || 'unknown';
    const limit = auth.loginRateLimit(ip);
    if (!limit.allowed) return res.redirect('/admin/login?locked=1');
    const password = String(req.body.password || '');
    if (!auth.verifyPassword(password, settings().admin_password_hash)) {
      auth.recordLoginFailure(ip);
      return res.redirect('/admin/login?error=1');
    }
    auth.recordLoginSuccess(ip);
    const session = auth.createSession(db, cfg.SESSION_DAYS);
    res.cookie('admin_sid', session.token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: cfg.SESSION_DAYS * 24 * 3600 * 1000,
    });
    res.redirect('/admin');
  });

  admin.use(auth.adminMiddleware(db));
  admin.use(auth.csrfMiddleware);

  admin.post('/logout', (req, res) => {
    auth.deleteSession(db, req.cookies.admin_sid);
    res.clearCookie('admin_sid', { path: '/' });
    res.redirect('/admin/login');
  });

  admin.get('/', (req, res) => {
    domain.expireOrders(db, nowIso());
    const counts = {};
    for (const row of db.prepare('SELECT status, COUNT(*) AS c FROM orders GROUP BY status').all()) counts[row.status] = row.c;
    const revenue = db.prepare("SELECT COALESCE(SUM(total_kzt), 0) AS s FROM orders WHERE status = 'confirmed'").get().s;
    const today = nowIso().slice(0, 10);
    const todayOrders = db.prepare('SELECT COUNT(*) AS c FROM orders WHERE substr(created_at, 1, 10) = ?').get(today).c;
    const recent = db
      .prepare('SELECT o.*, e.title_ru AS event_title FROM orders o JOIN events e ON e.id = o.event_id ORDER BY o.id DESC LIMIT 10')
      .all();
    res.render('admin/dashboard', { title: 'Панель управления', admin: req.admin, counts, revenue, todayOrders, recent, active: 'dashboard' });
  });

  admin.get('/orders', (req, res) => {
    domain.expireOrders(db, nowIso());
    const status = String(req.query.status || '');
    const allowed = ['pending_payment', 'awaiting_review', 'confirmed', 'rejected', 'expired'];
    let sql = `SELECT o.*, e.title_ru AS event_title, (SELECT COUNT(*) FROM order_seats os WHERE os.order_id = o.id) AS seats_count FROM orders o JOIN events e ON e.id = o.event_id`;
    const params = [];
    if (allowed.includes(status)) {
      sql += ' WHERE o.status = ?';
      params.push(status);
    }
    sql += ' ORDER BY o.id DESC LIMIT 300';
    const orders = db.prepare(sql).all(...params);
    res.render('admin/orders', { title: 'Заказы', admin: req.admin, orders, status, active: 'orders' });
  });

  admin.get('/orders/:id', (req, res) => {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(Number(req.params.id));
    if (!order) return res.status(404).render('admin/order', { title: 'Заказ не найден', admin: req.admin, order: null, active: 'orders' });
    const raw = getEventById(order.event_id);
    const seats = domain.getOrderSeats(db, order.id);
    const tickets = domain.getTickets(db, order.id);
    const receipt = order.receipt_path || '';
    const receiptIsPdf = receipt.endsWith('.pdf');
    res.render('admin/order', {
      title: 'Заказ ' + order.public_token,
      admin: req.admin,
      order,
      event: raw,
      seats,
      tickets,
      receipt,
      receiptIsPdf,
      notice: String(req.query.notice || ''),
      error: String(req.query.error || ''),
      active: 'orders',
    });
  });

  admin.get('/receipts/:file', (req, res) => {
    const file = req.params.file;
    if (!/^[a-f0-9]{32}\.(jpg|png|webp|pdf)$/.test(file)) return res.status(404).send('not found');
    const full = path.join(receiptsDir, file);
    if (!fs.existsSync(full)) return res.status(404).send('not found');
    const ext = file.split('.').pop();
    const types = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' };
    res.setHeader('Content-Type', types[ext]);
    res.setHeader('Content-Disposition', 'inline');
    res.sendFile(full);
  });

  admin.post('/orders/:id/confirm', (req, res) => {
    const id = Number(req.params.id);
    try {
      domain.confirmOrder(db, id, { actor: 'admin', nowIso: nowIso() });
      res.redirect(`/admin/orders/${id}?notice=confirmed`);
    } catch (error) {
      res.redirect(`/admin/orders/${id}?error=${encodeURIComponent(error.message)}`);
    }
  });

  admin.post('/orders/:id/reject', (req, res) => {
    const id = Number(req.params.id);
    try {
      domain.rejectOrder(db, id, String(req.body.reason || '').slice(0, 300), { actor: 'admin', nowIso: nowIso() });
      res.redirect(`/admin/orders/${id}?notice=rejected`);
    } catch (error) {
      res.redirect(`/admin/orders/${id}?error=${encodeURIComponent(error.message)}`);
    }
  });

  function venuesWithDetails() {
    const venues = db
      .prepare('SELECT v.*, c.name_ru AS city_name FROM venues v JOIN cities c ON c.id = v.city_id ORDER BY c.sort, v.name')
      .all();
    for (const venue of venues) {
      venue.categories = db.prepare('SELECT * FROM venue_categories WHERE venue_id = ? ORDER BY id').all(venue.id);
      venue.rows = db.prepare('SELECT * FROM hall_rows WHERE venue_id = ? ORDER BY row_index').all(venue.id);
    }
    return venues;
  }

  function generateEventSeats(eventId, venueId, prices, now) {
    const rows = db.prepare('SELECT * FROM hall_rows WHERE venue_id = ? ORDER BY row_index').all(venueId);
    const insertSeat = db.prepare(
      `INSERT INTO event_seats (event_id, seat_key, sector, row_index, row_label, seat_number, category_code, price_kzt, status, order_id, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'free', NULL, ?)`,
    );
    for (const row of rows) {
      for (let n = 1; n <= row.seats; n += 1) {
        insertSeat.run(eventId, `r${row.row_index}-s${n}`, row.sector || 'Зал', row.row_index, row.row_label, n, row.category_code, prices[row.category_code] || 0, now);
      }
    }
  }

  /**
   * Propagate venue layout/category edits to its events.
   * Events with orders keep their seats; when the hall structure changed we only
   * regenerate events without orders (the caller blocks structural edits when
   * orders exist).
   */
  function syncVenueEvents(venueId, now, regenerateSeats) {
    const cats = db.prepare('SELECT * FROM venue_categories WHERE venue_id = ?').all(venueId);
    const catCodes = new Set(cats.map((c) => c.code));
    const events = db.prepare('SELECT * FROM events WHERE venue_id = ?').all(venueId);
    for (const ev of events) {
      const orderCount = db.prepare('SELECT COUNT(*) AS c FROM orders WHERE event_id = ?').get(ev.id).c;
      const current = Object.fromEntries(
        db.prepare('SELECT category_code, price_kzt FROM event_prices WHERE event_id = ?').all(ev.id).map((r) => [r.category_code, r.price_kzt]),
      );
      const prices = {};
      for (const c of cats) {
        const price = current[c.code] !== undefined ? current[c.code] : c.default_price;
        prices[c.code] = price;
        db.prepare(
          'INSERT INTO event_prices (event_id, category_code, price_kzt) VALUES (?, ?, ?) ON CONFLICT(event_id, category_code) DO UPDATE SET price_kzt = excluded.price_kzt',
        ).run(ev.id, c.code, price);
      }
      for (const code of Object.keys(current)) {
        if (!catCodes.has(code)) db.prepare('DELETE FROM event_prices WHERE event_id = ? AND category_code = ?').run(ev.id, code);
      }
      if (regenerateSeats && orderCount === 0) {
        db.prepare('DELETE FROM event_seats WHERE event_id = ?').run(ev.id);
        generateEventSeats(ev.id, venueId, prices, now);
      }
    }
  }

  admin.get('/events', (req, res) => {
    const events = db
      .prepare(
        `SELECT e.*, c.name_ru AS city_name, v.name AS venue_name,
          (SELECT COUNT(*) FROM event_seats s WHERE s.event_id = e.id) AS seats_count,
          (SELECT COUNT(*) FROM event_seats s WHERE s.event_id = e.id AND s.status = 'free') AS free_count,
          (SELECT COUNT(*) FROM orders o WHERE o.event_id = e.id) AS orders_count
         FROM events e JOIN cities c ON c.id = e.city_id JOIN venues v ON v.id = e.venue_id
         ORDER BY e.starts_at DESC`,
      )
      .all();
    res.render('admin/events', { title: 'События', admin: req.admin, events, active: 'events' });
  });

  admin.get('/events/new', (req, res) => {
    res.render('admin/event-edit', {
      title: 'Новое событие',
      admin: req.admin,
      venues: venuesWithDetails(),
      cities: db.prepare('SELECT * FROM cities ORDER BY sort, id').all(),
      event: null,
      prices: {},
      categories: i18n.categoryList('ru'),
      startsInput: '',
      error: '',
      active: 'events',
    });
  });

  function parseEventBody(req) {
    const body = req.body || {};
    const cityId = Number(body.city_id);
    const venueId = Number(body.venue_id);
    const venue = db.prepare('SELECT * FROM venues WHERE id = ?').get(venueId);
    if (!venue || venue.city_id !== cityId) throw new Error('Площадка не принадлежит выбранному городу');
    const startsAt = fromAlmatyInput(body.starts_at);
    if (!startsAt) throw new Error('Укажите корректные дату и время');
    const titleRu = String(body.title_ru || '').trim();
    if (titleRu.length < 2) throw new Error('Укажите название на русском');
    const categories = db.prepare('SELECT * FROM venue_categories WHERE venue_id = ?').all(venueId);
    const prices = {};
    for (const category of categories) {
      const raw = body['price_' + category.code];
      const value = raw === undefined || raw === '' ? category.default_price : Number.parseInt(raw, 10);
      if (!Number.isFinite(value) || value < 0) throw new Error('Некорректная цена для категории ' + category.code);
      prices[category.code] = value;
    }
    const slugInput = String(body.slug || '').trim().toLowerCase();
    let slug = slugInput ? slugify(slugInput) : slugify(titleRu);
    if (db.prepare('SELECT id FROM events WHERE slug = ?').get(slug)) {
      slug = `${slug}-${randomToken(2)}`;
    }
    return {
      cityId,
      venueId,
      startsAt,
      prices,
      slug,
      category: String(body.category || 'concerts'),
      title_ru: titleRu,
      title_kk: String(body.title_kk || '').trim() || titleRu,
      title_en: String(body.title_en || '').trim() || titleRu,
      description_ru: String(body.description_ru || '').trim(),
      description_kk: String(body.description_kk || '').trim(),
      description_en: String(body.description_en || '').trim(),
      poster_path: String(body.poster_path || '').trim() || '/img/posters/jaidarman.jpeg',
      age_rating: String(body.age_rating || '0+').trim().slice(0, 10),
      duration: String(body.duration || '').trim().slice(0, 60),
      status: body.status === 'draft' ? 'draft' : 'published',
      featured: body.featured === 'on' || body.featured === '1' ? 1 : 0,
    };
  }

  admin.post('/events', (req, res) => {
    let data;
    try {
      data = parseEventBody(req);
    } catch (error) {
      return res.status(400).render('admin/event-edit', {
        title: 'Новое событие',
        admin: req.admin,
        venues: venuesWithDetails(),
        cities: db.prepare('SELECT * FROM cities ORDER BY sort, id').all(),
        event: null,
        prices: {},
        categories: i18n.categoryList('ru'),
        startsInput: String((req.body || {}).starts_at || ''),
        error: error.message,
        active: 'events',
      });
    }
    const now = nowIso();
    let eventId;
    db.exec('BEGIN IMMEDIATE');
    try {
      const info = db
        .prepare(
          `INSERT INTO events (city_id, venue_id, slug, category, title_ru, title_kk, title_en, description_ru, description_kk,
            description_en, starts_at, poster_path, age_rating, duration, status, featured, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          data.cityId, data.venueId, data.slug, data.category, data.title_ru, data.title_kk, data.title_en,
          data.description_ru, data.description_kk, data.description_en, data.startsAt, data.poster_path,
          data.age_rating, data.duration, data.status, data.featured, now,
        );
      eventId = Number(info.lastInsertRowid);
      for (const [code, price] of Object.entries(data.prices)) {
        db.prepare('INSERT INTO event_prices (event_id, category_code, price_kzt) VALUES (?, ?, ?)').run(eventId, code, price);
      }
      const rows = db.prepare('SELECT * FROM hall_rows WHERE venue_id = ? ORDER BY row_index').all(data.venueId);
      const insertSeat = db.prepare(
        `INSERT INTO event_seats (event_id, seat_key, row_index, row_label, seat_number, category_code, price_kzt, status, order_id, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'free', NULL, ?)`,
      );
      for (const row of rows) {
        for (let n = 1; n <= row.seats; n += 1) {
          insertSeat.run(eventId, `r${row.row_index}-s${n}`, row.row_index, row.row_label, n, row.category_code, data.prices[row.category_code] || 0, now);
        }
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      return res.status(500).render('admin/event-edit', {
        title: 'Новое событие',
        admin: req.admin,
        venues: venuesWithDetails(),
        cities: db.prepare('SELECT * FROM cities ORDER BY sort, id').all(),
        event: null,
        prices: {},
        categories: i18n.categoryList('ru'),
        startsInput: String((req.body || {}).starts_at || ''),
        error: 'Ошибка сохранения: ' + error.message,
        active: 'events',
      });
    }
    res.redirect(`/admin/events/${eventId}`);
  });

  admin.get('/events/:id', (req, res) => {
    const event = db.prepare('SELECT * FROM events WHERE id = ?').get(Number(req.params.id));
    if (!event) return res.redirect('/admin/events');
    const prices = {};
    for (const row of db.prepare('SELECT category_code, price_kzt FROM event_prices WHERE event_id = ?').all(event.id)) {
      prices[row.category_code] = row.price_kzt;
    }
    const seats = db
      .prepare('SELECT seat_key, sector, row_index, row_label, seat_number, category_code, price_kzt, status FROM event_seats WHERE event_id = ? ORDER BY row_index, seat_number')
      .all(event.id);
    res.render('admin/event-edit', {
      title: 'Событие: ' + event.title_ru,
      admin: req.admin,
      venues: venuesWithDetails(),
      cities: db.prepare('SELECT * FROM cities ORDER BY sort, id').all(),
      event,
      prices,
      sectors: groupSeats(seats),
      categories: i18n.categoryList('ru'),
      startsInput: toAlmatyInput(event.starts_at),
      error: '',
      active: 'events',
    });
  });

  admin.get('/events/:id/seats', (req, res) => {
    const event = db.prepare('SELECT * FROM events WHERE id = ?').get(Number(req.params.id));
    if (!event) return res.redirect('/admin/events');
    const seats = db
      .prepare('SELECT seat_key, sector, row_index, row_label, seat_number, category_code, price_kzt, status FROM event_seats WHERE event_id = ? ORDER BY row_index, seat_number')
      .all(event.id);
    const counts = seats.reduce((acc, s) => {
      acc[s.status] = (acc[s.status] || 0) + 1;
      return acc;
    }, {});
    res.render('admin/seats', {
      title: 'Занятость мест: ' + event.title_ru,
      admin: req.admin,
      event,
      sectors: groupSeats(seats),
      counts,
      active: 'events',
    });
  });

  admin.post('/events/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM events WHERE id = ?').get(id);
    if (!existing) return res.redirect('/admin/events');
    let data;
    try {
      data = parseEventBody(req);
    } catch (error) {
      return res.redirect(`/admin/events/${id}?error=${encodeURIComponent(error.message)}`);
    }
    const venueChanged = existing.venue_id !== data.venueId;
    if (venueChanged) {
      const orderCount = db.prepare('SELECT COUNT(*) AS c FROM orders WHERE event_id = ?').get(id).c;
      if (orderCount > 0) {
        return res.redirect(`/admin/events/${id}?error=${encodeURIComponent('Нельзя сменить площадку у события с заказами')}`);
      }
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE events SET city_id = ?, venue_id = ?, category = ?, title_ru = ?, title_kk = ?, title_en = ?, description_ru = ?,
          description_kk = ?, description_en = ?, starts_at = ?, poster_path = ?, age_rating = ?, duration = ?, status = ?, featured = ?
         WHERE id = ?`,
      ).run(
        data.cityId, data.venueId, data.category, data.title_ru, data.title_kk, data.title_en, data.description_ru,
        data.description_kk, data.description_en, data.startsAt, data.poster_path, data.age_rating, data.duration,
        data.status, data.featured, id,
      );
      if (venueChanged) {
        db.prepare('DELETE FROM event_seats WHERE event_id = ?').run(id);
        db.prepare('DELETE FROM event_prices WHERE event_id = ?').run(id);
        for (const [code, price] of Object.entries(data.prices)) {
          db.prepare('INSERT INTO event_prices (event_id, category_code, price_kzt) VALUES (?, ?, ?)').run(id, code, price);
        }
        generateEventSeats(id, data.venueId, data.prices, nowIso());
      } else {
        for (const [code, price] of Object.entries(data.prices)) {
          db.prepare(
            'INSERT INTO event_prices (event_id, category_code, price_kzt) VALUES (?, ?, ?) ON CONFLICT(event_id, category_code) DO UPDATE SET price_kzt = excluded.price_kzt',
          ).run(id, code, price);
          db.prepare('UPDATE event_seats SET price_kzt = ?, updated_at = ? WHERE event_id = ? AND category_code = ?').run(price, nowIso(), id, code);
        }
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      return res.redirect(`/admin/events/${id}?error=${encodeURIComponent(error.message)}`);
    }
    res.redirect(`/admin/events/${id}?notice=saved`);
  });

  admin.post('/events/:id/delete', (req, res) => {
    const id = Number(req.params.id);
    const orderCount = db.prepare('SELECT COUNT(*) AS c FROM orders WHERE event_id = ?').get(id).c;
    if (orderCount > 0) {
      return res.redirect(`/admin/events/${id}?error=${encodeURIComponent('Нельзя удалить событие с заказами')}`);
    }
    db.prepare('DELETE FROM events WHERE id = ?').run(id);
    res.redirect('/admin/events');
  });

  admin.get('/venues', (req, res) => {
    res.render('admin/venues', { title: 'Площадки', admin: req.admin, venues: venuesWithDetails(), active: 'venues' });
  });

  function venueTextareas(venue) {
    if (!venue) return { categoriesText: 'parter|Партер|Партер|Stalls|15000\nbalcony|Балкон|Балкон|Balcony|9000', rowsText: 'Зал|Ряд 1|12|parter\nЗал|Ряд 2|12|parter\nЗал|Ряд 3|12|balcony' };
    return {
      categoriesText: venue.categories.map((c) => `${c.code}|${c.name_ru}|${c.name_kk}|${c.name_en}|${c.default_price}`).join('\n'),
      rowsText: venue.rows.map((r) => `${r.sector || 'Зал'}|${r.row_label}|${r.seats}|${r.category_code}`).join('\n'),
    };
  }

  admin.get('/venues/new', (req, res) => {
    const { categoriesText, rowsText } = venueTextareas(null);
    res.render('admin/venue-edit', {
      title: 'Новая площадка',
      admin: req.admin,
      venue: null,
      cities: db.prepare('SELECT * FROM cities ORDER BY sort, id').all(),
      categoriesText,
      rowsText,
      error: '',
      active: 'venues',
    });
  });

  function parseVenueBody(body) {
    const cityId = Number(body.city_id);
    const city = db.prepare('SELECT id FROM cities WHERE id = ?').get(cityId);
    if (!city) throw new Error('Выберите город');
    const name = String(body.name || '').trim();
    const address = String(body.address || '').trim();
    const hallName = String(body.hall_name || '').trim();
    if (name.length < 2 || address.length < 2 || hallName.length < 1) throw new Error('Заполните название, адрес и зал');
    const categories = [];
    for (const line of String(body.categories || '').split(/\r?\n/)) {
      const text = line.trim();
      if (!text) continue;
      const parts = text.split('|').map((x) => x.trim());
      if (parts.length < 5) throw new Error('Формат категории: код|RU|KK|EN|цена');
      const [code, ru, kk, en, price] = parts;
      if (!/^[a-z0-9_]{2,20}$/.test(code)) throw new Error('Код категории: латиница, цифры, _ (2–20)');
      categories.push({ code, name_ru: ru, name_kk: kk || ru, name_en: en || ru, default_price: Math.max(0, Number.parseInt(price, 10) || 0) });
    }
    if (!categories.length) throw new Error('Добавьте хотя бы одну категорию');
    const codes = new Set(categories.map((c) => c.code));
    const rows = [];
    let index = 0;
    for (const line of String(body.rows || '').split(/\r?\n/)) {
      const text = line.trim();
      if (!text) continue;
      const parts = text.split('|').map((x) => x.trim());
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
      rows.push({ sector: sector || 'Зал', row_index: index, row_label: label || `Ряд ${index}`, seats, category_code: category });
    }
    if (!rows.length) throw new Error('Добавьте хотя бы один ряд');
    if (rows.length > 80) throw new Error('Слишком много рядов (максимум 80)');
    return { cityId, name, address, hallName, categories, rows };
  }

  admin.post('/venues', (req, res) => {
    let data;
    try {
      data = parseVenueBody(req.body || {});
    } catch (error) {
      return res.status(400).render('admin/venue-edit', {
        title: 'Новая площадка',
        admin: req.admin,
        venue: null,
        cities: db.prepare('SELECT * FROM cities ORDER BY sort, id').all(),
        categoriesText: String((req.body || {}).categories || ''),
        rowsText: String((req.body || {}).rows || ''),
        error: error.message,
        active: 'venues',
      });
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      const info = db.prepare('INSERT INTO venues (city_id, name, address, hall_name, created_at) VALUES (?, ?, ?, ?, ?)').run(data.cityId, data.name, data.address, data.hallName, nowIso());
      const venueId = Number(info.lastInsertRowid);
      for (const category of data.categories) {
        db.prepare('INSERT INTO venue_categories (venue_id, code, name_ru, name_kk, name_en, default_price) VALUES (?, ?, ?, ?, ?, ?)').run(venueId, category.code, category.name_ru, category.name_kk, category.name_en, category.default_price);
      }
      for (const row of data.rows) {
        db.prepare('INSERT INTO hall_rows (venue_id, sector, row_index, row_label, seats, category_code) VALUES (?, ?, ?, ?, ?, ?)').run(venueId, row.sector || 'Зал', row.row_index, row.row_label, row.seats, row.category_code);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      return res.status(500).render('admin/venue-edit', {
        title: 'Новая площадка',
        admin: req.admin,
        venue: null,
        cities: db.prepare('SELECT * FROM cities ORDER BY sort, id').all(),
        categoriesText: String((req.body || {}).categories || ''),
        rowsText: String((req.body || {}).rows || ''),
        error: 'Ошибка сохранения: ' + error.message,
        active: 'venues',
      });
    }
    res.redirect('/admin/venues');
  });

  admin.get('/venues/:id', (req, res) => {
    const venue = db.prepare('SELECT * FROM venues WHERE id = ?').get(Number(req.params.id));
    if (!venue) return res.redirect('/admin/venues');
    venue.categories = db.prepare('SELECT * FROM venue_categories WHERE venue_id = ? ORDER BY id').all(venue.id);
    venue.rows = db.prepare('SELECT * FROM hall_rows WHERE venue_id = ? ORDER BY row_index').all(venue.id);
    const { categoriesText, rowsText } = venueTextareas(venue);
    res.render('admin/venue-edit', {
      title: 'Площадка: ' + venue.name,
      admin: req.admin,
      venue,
      cities: db.prepare('SELECT * FROM cities ORDER BY sort, id').all(),
      categoriesText,
      rowsText,
      error: '',
      active: 'venues',
    });
  });

  admin.post('/venues/:id', (req, res) => {
    const id = Number(req.params.id);
    const venue = db.prepare('SELECT * FROM venues WHERE id = ?').get(id);
    if (!venue) return res.redirect('/admin/venues');
    let data;
    try {
      data = parseVenueBody(req.body || {});
    } catch (error) {
      return res.redirect(`/admin/venues/${id}?error=${encodeURIComponent(error.message)}`);
    }
    const oldCats = db.prepare('SELECT code FROM venue_categories WHERE venue_id = ? ORDER BY code').all(id).map((r) => r.code).join(',');
    const oldRows = db.prepare('SELECT sector, row_index, row_label, seats, category_code FROM hall_rows WHERE venue_id = ? ORDER BY row_index').all(id).map((r) => `${r.sector}:${r.row_index}:${r.row_label}:${r.seats}:${r.category_code}`).join(',');
    const newCats = data.categories.map((c) => c.code).sort().join(',');
    const newRows = data.rows.map((r) => `${r.sector}:${r.row_index}:${r.row_label}:${r.seats}:${r.category_code}`).join(',');
    const structureChanged = oldCats !== newCats || oldRows !== newRows;
    if (structureChanged) {
      const orderCount = db
        .prepare('SELECT COUNT(*) AS c FROM orders o JOIN events e ON e.id = o.event_id WHERE e.venue_id = ?')
        .get(id).c;
      if (orderCount > 0) {
        return res.redirect(`/admin/venues/${id}?error=${encodeURIComponent('Нельзя менять схему зала, пока у событий площадки есть заказы')}`);
      }
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE venues SET city_id = ?, name = ?, address = ?, hall_name = ? WHERE id = ?').run(data.cityId, data.name, data.address, data.hallName, id);
      db.prepare('DELETE FROM venue_categories WHERE venue_id = ?').run(id);
      for (const category of data.categories) {
        db.prepare('INSERT INTO venue_categories (venue_id, code, name_ru, name_kk, name_en, default_price) VALUES (?, ?, ?, ?, ?, ?)').run(id, category.code, category.name_ru, category.name_kk, category.name_en, category.default_price);
      }
      db.prepare('DELETE FROM hall_rows WHERE venue_id = ?').run(id);
      for (const row of data.rows) {
        db.prepare('INSERT INTO hall_rows (venue_id, sector, row_index, row_label, seats, category_code) VALUES (?, ?, ?, ?, ?, ?)').run(id, row.sector || 'Зал', row.row_index, row.row_label, row.seats, row.category_code);
      }
      syncVenueEvents(id, nowIso(), structureChanged);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      return res.redirect(`/admin/venues/${id}?error=${encodeURIComponent(error.message)}`);
    }
    res.redirect('/admin/venues');
  });

  admin.post('/venues/:id/delete', (req, res) => {
    const id = Number(req.params.id);
    const count = db.prepare('SELECT COUNT(*) AS c FROM events WHERE venue_id = ?').get(id).c;
    if (count > 0) return res.redirect(`/admin/venues/${id}?error=${encodeURIComponent('Нельзя удалить площадку, у которой есть события')}`);
    db.prepare('DELETE FROM venues WHERE id = ?').run(id);
    res.redirect('/admin/venues');
  });

  const SETTING_KEYS = [
    'site_name', 'service_fee_per_ticket', 'booking_minutes', 'receipt_hold_hours', 'payment_mode',
    'direct_card_number', 'direct_card_holder', 'direct_bank_name', 'payment_unavailable_notice',
    'support_phone', 'support_email', 'telegram_bot_token', 'telegram_chat_id',
    'crocopay_client_id', 'crocopay_client_secret', 'site_base_url',
    'legal_name', 'legal_bin', 'legal_address', 'legal_iik', 'legal_bank',
  ];

  admin.get('/settings', (req, res) => {
    res.render('admin/settings', {
      title: 'Настройки',
      admin: req.admin,
      s: settings(),
      notice: String(req.query.notice || ''),
      error: String(req.query.error || ''),
      active: 'settings',
    });
  });

  admin.post('/settings', (req, res) => {
    const body = req.body || {};
    try {
      for (const key of SETTING_KEYS) {
        if (Object.prototype.hasOwnProperty.call(body, key)) setSetting(db, key, String(body[key] ?? '').slice(0, 4000));
      }
      if (String(body.new_password || '').length > 0) {
        auth.setAdminPassword(db, String(body.new_password));
      }
      res.redirect('/admin/settings?notice=saved');
    } catch (error) {
      res.redirect(`/admin/settings?error=${encodeURIComponent(error.message)}`);
    }
  });

  app.use('/admin', admin);

  // admin API (must be defined before the JSON 404 catch-all)
  app.post('/api/admin/events/:id/seat-toggle', auth.adminMiddleware(db), auth.csrfMiddleware, (req, res) => {
    try {
      const result = domain.toggleSeatBlock(db, Number(req.params.id), String((req.body || {}).seatKey || ''), nowIso());
      res.json({ ok: true, status: result.status });
    } catch (error) {
      if (error instanceof domain.OrderError) return res.status(409).json({ ok: false, error: error.code });
      console.error(error);
      res.status(500).json({ ok: false, error: 'internal' });
    }
  });

  // 404 + error handlers
  app.use((req, res) => {
    if (req.path.startsWith('/api/')) return res.status(404).json({ ok: false, error: 'not_found' });
    const localeMatch = req.path.match(/^\/(ru|kk|en)(?=\/|$)/);
    const locale = localeMatch ? localeMatch[1] : 'ru';
    res.status(404).render('404', { ...baseLocals(req, locale), title: i18n.t(locale, 'common.notFoundTitle'), bodyClass: 'page-404' });
  });

  app.use((error, req, res, next) => {
    console.error('[error]', error);
    if (res.headersSent) return next(error);
    if (req.path.startsWith('/api/')) return res.status(500).json({ ok: false, error: 'internal' });
    const localeMatch = req.path.match(/^\/(ru|kk|en)(?=\/|$)/);
    const locale = localeMatch ? localeMatch[1] : 'ru';
    res.status(500).render('404', { ...baseLocals(req, locale), title: i18n.t(locale, 'common.errorTitle'), bodyClass: 'page-404' });
  });

  return app;
}

module.exports = { createApp, detectReceiptType, parseSeats, slugify, toAlmatyInput, fromAlmatyInput };
