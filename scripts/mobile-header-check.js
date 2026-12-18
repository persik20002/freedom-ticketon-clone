const { spawn } = require('child_process');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9228;
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
(async () => {
  const proc = spawn(chrome, ['--headless=new','--disable-gpu','--hide-scrollbars','--no-first-run','--remote-debugging-port=' + port, '--user-data-dir=' + process.env.TEMP + '/chrome-cdp-m3', '--window-size=390,844', 'about:blank'], { stdio: 'ignore' });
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
  await send('Page.navigate', { url: 'http://127.0.0.1:3000/ru/' });
  await sleep(1800);
  const res = await send('Runtime.evaluate', { expression: `JSON.stringify({ innerWidth: window.innerWidth, scrollWidth: document.documentElement.scrollWidth, header: document.querySelector('.site-header').getBoundingClientRect().toJSON(), main: document.querySelector('.header-main').getBoundingClientRect().toJSON(), city: document.querySelector('.city-form')?.getBoundingClientRect().toJSON(), search: document.querySelector('.search-form')?.getBoundingClientRect().toJSON(), links: document.querySelector('.header-links')?.getBoundingClientRect().toJSON(), font: getComputedStyle(document.body).fontFamily, slider: document.querySelector('.slider-track')?.scrollWidth })`, returnByValue: true });
  console.log(res.result.result.value);
  ws.close(); proc.kill();
})().catch(e => { console.error(e); process.exit(1); });
