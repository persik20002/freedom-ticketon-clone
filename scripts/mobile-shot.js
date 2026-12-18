const { spawn } = require('child_process');
const fs = require('fs');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const shots = 'C:/Users/manul/Desktop/сайттт/screenshots';
const port = 9229;
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
(async () => {
  const proc = spawn(chrome, ['--headless=new','--disable-gpu','--hide-scrollbars','--no-first-run','--remote-debugging-port=' + port, '--user-data-dir=' + process.env.TEMP + '/chrome-cdp-m4', '--window-size=390,844', 'about:blank'], { stdio: 'ignore' });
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
  await send('Page.navigate', { url: 'http://127.0.0.1:3000/ru/' });
  await sleep(1800);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  if (shot.result && shot.result.data) fs.writeFileSync(shots + '/home-v2-mobile-emu.png', Buffer.from(shot.result.data, 'base64'));
  console.log('saved', fs.existsSync(shots + '/home-v2-mobile-emu.png'));
  ws.close(); proc.kill();
})().catch(e => { console.error(e); process.exit(1); });
