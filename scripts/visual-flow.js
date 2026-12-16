const fs = require('fs');
const { execFileSync } = require('child_process');
const base = 'http://127.0.0.1:3000';
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const shots = 'C:/Users/manul/Desktop/сайттт/screenshots';
fs.mkdirSync(shots, { recursive: true });
const profile = process.env.TEMP + '/chrome-shot-profile';
function shot(name, url, size = '1440,1000') {
  try { execFileSync(chrome, ['--headless=new','--disable-gpu','--hide-scrollbars','--no-first-run','--user-data-dir=' + profile, '--window-size=' + size, '--screenshot=' + shots + '/' + name + '.png', url], { timeout: 30000, stdio: 'ignore' }); } catch (e) { console.log('shot fail', name, e.message); }
  console.log('shot', name, fs.existsSync(shots + '/' + name + '.png'));
}
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000000020001e221bc330000000049454e44ae426082','hex');
(async () => {
  const seatsRes = await fetch(base + '/api/events/1/seats');
  const seats = await seatsRes.json();
  const free = seats.seats.filter(s => s.status === 'free').slice(0, 2);
  const event = (await (await fetch(base + '/ru/')).text()).match(/\/ru\/events\/([a-z0-9-]+)/);
  // get event slug by id 1
  const ev = await (await fetch(base + '/api/events/1/seats')).json();
  // checkout screenshot (find slug via DB is easier: use known slug)
  shot('checkout', base + '/ru/checkout?event=romeo-i-dzhuletta-premiera-almaty&seats=' + encodeURIComponent(free.map(s => s.seat_key).join(',')), '1440,1000');
  const orderRes = await fetch(base + '/api/orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ eventId: 1, seats: free.map(s => s.seat_key), name: 'Айгерим Серикова', phone: '+7 700 123 45 67', email: 'aigerim@example.com', locale: 'ru' }) });
  const order = await orderRes.json();
  console.log('order', order.ok, order.token, order.total);
  shot('payment', base + '/ru/payment/' + order.token, '1440,1100');
  const fd = new FormData();
  fd.append('receipt', new Blob([PNG], { type: 'image/png' }), 'receipt.png');
  const up = await fetch(base + '/ru/payment/' + order.token + '/receipt', { method: 'POST', body: fd, redirect: 'manual' });
  console.log('upload', up.status, up.headers.get('location'));
  shot('payment-review', base + '/ru/payment/' + order.token, '1440,1000');
  const login = await fetch(base + '/admin/login', { method: 'POST', body: new URLSearchParams({ password: 'admin123' }), redirect: 'manual' });
  const cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  const page = await (await fetch(base + '/admin', { headers: { cookie } })).text();
  const csrf = page.match(/name="csrf-token" content="([^"]+)"/)[1];
  const orderRow = await (await fetch(base + '/admin/orders?status=awaiting_review', { headers: { cookie } })).text();
  const idMatch = orderRow.match(/\/admin\/orders\/(\d+)"/);
  console.log('order id in admin', idMatch && idMatch[1]);
  const orderId = idMatch ? idMatch[1] : null;
  if (orderId) {
    const conf = await fetch(base + '/admin/orders/' + orderId + '/confirm', { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ _csrf: csrf }), redirect: 'manual' });
    console.log('confirm', conf.status, conf.headers.get('location'));
  }
  shot('ticket', base + '/ru/ticket/' + order.token, '1440,1000');
  shot('admin-login', base + '/admin/login', '1200,800');
  shot('home-kk', base + '/kk/', '1440,900');
  shot('home-en', base + '/en/', '1440,900');
})();
