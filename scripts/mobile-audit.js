const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const shots = 'C:/Users/manul/Desktop/сайттт/screenshots';
fs.mkdirSync(shots, { recursive: true });
const base = 'http://127.0.0.1:3000';
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000000020001e221bc330000000049454e44ae426082','hex');
(async () => {
  // create an order on the live server for payment/ticket screenshots
  const seats = await (await fetch(base + '/api/events/1/seats')).json();
  const free = seats.seats.filter(s => s.status === 'free').slice(0, 2);
  const orderRes = await fetch(base + '/api/orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ eventId: 1, seats: free.map(s => s.seat_key), name: 'Айгерим Серикова', phone: '+7 700 123 45 67', email: 'aigerim@example.com', locale: 'ru' }) });
  const order = await orderRes.json();
  console.log('order', order.ok, order.token);
  const fd = new FormData(); fd.append('receipt', new Blob([PNG], { type: 'image/png' }), 'receipt.png');
  await fetch(base + '/ru/payment/' + order.token + '/receipt', { method: 'POST', body: fd, redirect: 'manual' });
  const login = await fetch(base + '/admin/login', { method: 'POST', body: new URLSearchParams({ password: 'ticketon2026' }), redirect: 'manual' });
  const cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  const adminPage = await (await fetch(base + '/admin/orders', { headers: { cookie } })).text();
  const csrf = adminPage.match(/name="csrf-token" content="([^"]+)"/)[1];
  const idMatch = adminPage.match(/\/admin\/orders\/(\d+)"/);
  if (idMatch) await fetch(base + '/admin/orders/' + idMatch[1] + '/confirm', { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ _csrf: csrf }), redirect: 'manual' });
  const pages = [
    ['m-home', base + '/ru/'],
    ['m-event', base + '/ru/events/romeo-i-dzhuletta-premiera-almaty'],
    ['m-checkout', base + '/ru/checkout?event=romeo-i-dzhuletta-premiera-almaty&seats=' + encodeURIComponent(free.map(s => s.seat_key).join(','))],
    ['m-payment', base + '/ru/payment/' + order.token],
    ['m-ticket', base + '/ru/ticket/' + order.token],
    ['m-faq', base + '/ru/faq'],
    ['m-legal', base + '/ru/legal/offer'],
    ['m-admin-login', base + '/admin/login'],
    ['m-my', base + '/ru/my']
  ];
  const port = 9226;
  const proc = spawn(chrome, ['--headless=new','--disable-gpu','--hide-scrollbars','--no-first-run','--remote-debugging-port=' + port, '--user-data-dir=' + process.env.TEMP + '/chrome-cdp-mobile', '--window-size=390,844', 'about:blank'], { stdio: 'ignore' });
  await sleep(2500);
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
  const target = targets.find(t => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  for (const [name, url] of pages) {
    await send('Page.navigate', { url });
    await sleep(1600);
    const metrics = await send('Runtime.evaluate', { expression: `JSON.stringify({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, scrollHeight: document.documentElement.scrollHeight, overflowX: document.documentElement.scrollWidth > window.innerWidth + 1, wide: Array.from(document.querySelectorAll('body *')).filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > window.innerWidth + 2 && getComputedStyle(e).position !== 'fixed'; }).slice(0, 8).map(e => (e.tagName + '.' + (e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className || '')).slice(0, 60) + ' right=' + Math.round(e.getBoundingClientRect().right)) })`, returnByValue: true });
    console.log(name, metrics.result.result.value);
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    if (shot.result && shot.result.data) fs.writeFileSync(shots + '/' + name + '.png', Buffer.from(shot.result.data, 'base64'));
  }
  ws.close(); proc.kill();
})().catch(e => { console.error(e); process.exit(1); });
