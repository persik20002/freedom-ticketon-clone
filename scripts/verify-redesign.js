const { spawn } = require('child_process');
const fs = require('fs');
const { openDb } = require('../src/db');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const shots = 'C:/Users/manul/Desktop/сайттт/screenshots';
fs.mkdirSync(shots, { recursive: true });
const base = 'http://127.0.0.1:3000';
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
async function shot(url, name, size = '1440,1000') {
  const { execFileSync } = require('child_process');
  try { execFileSync(chrome, ['--headless=new','--disable-gpu','--hide-scrollbars','--no-first-run','--user-data-dir=' + process.env.TEMP + '/chrome-shot-profile', '--window-size=' + size, '--screenshot=' + shots + '/' + name + '.png', url], { timeout: 30000, stdio: 'ignore' }); } catch (e) {}
  console.log('shot', name, fs.existsSync(shots + '/' + name + '.png'));
}
(async () => {
  await sleep(1500);
  for (const p of ['/img/freedom-ticketon.webp','/img/ticketon-icon.jpeg','/img/pay/visa.svg','/img/pay/mastercard.svg','/img/pay/halyk.svg','/img/pay/freedom.svg','/img/pay/kaspi.svg','/img/pay/applepay.svg','/img/pay/googlepay.svg']) {
    const r = await fetch(base + p); console.log('asset', p, r.status, r.headers.get('content-type'));
  }
  await shot(base + '/ru/', 'home-green');
  await shot(base + '/ru/events/romeo-i-dzhuletta-premiera-almaty', 'event-green');
  // CDP for admin seat editor
  const login = await fetch(base + '/admin/login', { method: 'POST', body: new URLSearchParams({ password: 'admin123' }), redirect: 'manual' });
  const sid = login.headers.getSetCookie().find(c => c.startsWith('admin_sid=')).split(';')[0].split('=')[1];
  const port = 9224;
  const proc = spawn(chrome, ['--headless=new','--disable-gpu','--hide-scrollbars','--no-first-run','--remote-debugging-port=' + port, '--user-data-dir=' + process.env.TEMP + '/chrome-cdp-profile2', '--window-size=1440,1000', 'about:blank'], { stdio: 'ignore' });
  await sleep(2500);
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
  const target = targets.find(t => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Network.enable'); await send('Page.enable'); await send('Runtime.enable');
  await send('Network.setCookie', { name: 'admin_sid', value: sid, domain: '127.0.0.1', path: '/', httpOnly: true });
  await send('Page.navigate', { url: base + '/admin/events/1/seats' });
  await sleep(1800);
  const s1 = await send('Page.captureScreenshot', { format: 'png' });
  if (s1.result && s1.result.data) fs.writeFileSync(shots + '/admin-seats.png', Buffer.from(s1.result.data, 'base64'));
  console.log('shot admin-seats', fs.existsSync(shots + '/admin-seats.png'));
  const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result.result.value;
  const before = await ev(`(() => { const b = document.querySelector('.seat-admin.seat-free'); return b ? { key: b.dataset.key, status: b.dataset.status } : null; })()`);
  console.log('before click', JSON.stringify(before));
  await ev(`(() => { const b = document.querySelector('.seat-admin.seat-free'); if (b) b.click(); return true; })()`);
  await sleep(1200);
  const after = await ev(`(() => { const b = document.querySelector('.seat-admin[data-key="${before.key}"]'); return b ? { key: b.dataset.key, status: b.dataset.status, cls: b.className } : null; })()`);
  console.log('after click', JSON.stringify(after));
  const db = openDb('data/app.db');
  const dbStatus = db.prepare('SELECT status FROM event_seats WHERE event_id = 1 AND seat_key = ?').get(before.key).status;
  console.log('db status after click', dbStatus);
  // toggle back
  await ev(`(() => { const b = document.querySelector('.seat-admin[data-key="${before.key}"]'); if (b) b.click(); return true; })()`);
  await sleep(1000);
  const back = db.prepare('SELECT status FROM event_seats WHERE event_id = 1 AND seat_key = ?').get(before.key).status;
  console.log('db status after second click', back);
  db.close();
  ws.close(); proc.kill();
})().catch(e => { console.error(e); process.exit(1); });
