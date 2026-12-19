'use strict';

function shortNumber(token) {
  return String((parseInt(String(token).slice(0, 8), 16) % 900000) + 100000);
}

function mountOrderLookup(app, db) {
  app.post(/^\/(ru|kk|en)\/my$/, (req, res) => {
    const locale = req.path.split('/')[1] || 'ru';
    const code = String((req.body && req.body.code) || '').trim();
    if (!code) return res.redirect('/' + locale + '/my');
    if (/^\d{6}$/.test(code)) {
      const rows = db.prepare('SELECT public_token FROM orders').all();
      const hit = rows.find((row) => shortNumber(row.public_token) === code);
      if (hit) return res.redirect('/' + locale + '/ticket/' + hit.public_token);
    }
    return res.redirect('/' + locale + '/ticket/' + encodeURIComponent(code));
  });
}

module.exports = { shortNumber, mountOrderLookup };
