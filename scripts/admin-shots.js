const { spawn } = require('child_process');
const fs = require('fs');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = process.env.TEMP + '/chrome-cdp-profile';
const shots = 'C:/Users/manul/Desktop/сайттт/screenshots';
fs.mkdirSync(shots, { recursive: true });
const port = 9223;
const base = 'http://127.0.0.1:3000';
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
(async () => {
  const login = await fetch(base + '/admin/login', { method: 'POST', body: new URLSearchParams({ password: 'admin123' }), redirect: 'manual' });
  const setCookie = login.headers.getSetCookie().find(c => c.startsWith('admin_sid='));
  const sid = setCookie.split(';')[0].split('=')[1];
  const proc = spawn(chrome, ['--headless=new','--disable-gpu','--hide-scrollbars','--no-first-run','--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--window-size=1440,1000', 'about:blank'], { stdio: 'ignore' });
  await sleep(2500);
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
  const target = targets.find(t => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Network.enable');
  await send('Page.enable');
  await send('Network.setCookie', { name: 'admin_sid', value: sid, domain: '127.0.0.1', path: '/', httpOnly: true });
  for (const [name, url] of [['admin-dashboard', base + '/admin'], ['admin-event-edit', base + '/admin/events/1'], ['admin-orders', base + '/admin/orders'], ['admin-settings', base + '/admin/settings']]) {
    await send('Page.navigate', { url });
    await sleep(1500);
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    if (shot.result && shot.result.data) { fs.writeFileSync(shots + '/' + name + '.png', Buffer.from(shot.result.data, 'base64')); console.log('shot', name); } else console.log('no data', name, JSON.stringify(shot).slice(0, 200));
  }
  ws.close(); proc.kill();
})().catch(e => { console.error(e); process.exit(1); });
