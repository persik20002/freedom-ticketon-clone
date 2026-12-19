const { spawn } = require('child_process');
const fs = require('fs');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const shots = 'C:/Users/manul/Desktop/сайттт/screenshots';
const port = 9230;
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
(async () => {
  const proc = spawn(chrome, ['--headless=new','--disable-gpu','--hide-scrollbars','--no-first-run','--remote-debugging-port=' + port, '--user-data-dir=' + process.env.TEMP + '/chrome-cdp-m5', '--window-size=1440,1200', 'about:blank'], { stdio: 'ignore' });
  await sleep(2500);
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
  const target = targets.find(t => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const js = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
  await send('Page.enable'); await send('Runtime.enable');
  const pages = { theatre: 'romeo-i-dzhuletta-premiera-almaty', cinema: 'duna-chast-tretya-almaty', humour: 'galym-kaliakbarov-stand-up-astana', sport: 'hk-arlan-hk-gornyak-kokshetau', concert: 'jaidarman-top-final-almaty' };
  for (const [name, slug] of Object.entries(pages)) {
    await send('Page.navigate', { url: 'http://127.0.0.1:3000/ru/events/' + slug });
    await sleep(1500);
    await js('document.getElementById("open-seat-modal").click()');
    await sleep(700);
    const size = await js(`(() => { const el = document.querySelector('.seat-modal-panel'); if (!el) return null; return JSON.stringify({ w: innerWidth, h: innerHeight }); })()`);
    if (!size) { console.log('no modal for', name); continue; }
    const { w, h } = JSON.parse(size);
    const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: w, height: Math.min(h, 1600), scale: 1 } });
    if (shot.result && shot.result.data) fs.writeFileSync(shots + '/seats-' + name + '.png', Buffer.from(shot.result.data, 'base64'));
    console.log('saved', name, w, h);
  }
  ws.close(); proc.kill();
})().catch(e => { console.error(e); process.exit(1); });
