const { spawn } = require('child_process');
const fs = require('fs');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const shots = 'C:/Users/manul/Desktop/сайттт/screenshots';
const port = 9225;
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
(async () => {
  const proc = spawn(chrome, ['--headless=new','--disable-gpu','--hide-scrollbars','--no-first-run','--remote-debugging-port=' + port, '--user-data-dir=' + process.env.TEMP + '/chrome-cdp-profile3', '--window-size=1440,1000', 'about:blank'], { stdio: 'ignore' });
  await sleep(2500);
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
  const target = targets.find(t => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:3000/ru/' });
  await sleep(2000);
  const res = await send('Runtime.evaluate', { expression: `JSON.stringify({ logos: Array.from(document.querySelectorAll('.pay-badge img')).map(i => ({ alt: i.alt, complete: i.complete, w: i.naturalWidth })), brand: (() => { const i = document.querySelector('.logo-img'); return i ? { complete: i.complete, w: i.naturalWidth } : null; })(), bodyHasEmoji: /[\\u{1F300}-\\u{1FAFF}\\u{2600}-\\u{27BF}]/u.test(document.body.innerText) })`, returnByValue: true });
  console.log(res.result.result.value);
  await send('Runtime.evaluate', { expression: `window.scrollTo(0, document.body.scrollHeight)` });
  await sleep(800);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  if (shot.result && shot.result.data) fs.writeFileSync(shots + '/footer-green.png', Buffer.from(shot.result.data, 'base64'));
  console.log('footer shot', fs.existsSync(shots + '/footer-green.png'));
  ws.close(); proc.kill();
})().catch(e => { console.error(e); process.exit(1); });
