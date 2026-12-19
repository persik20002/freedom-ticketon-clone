const { spawn } = require('child_process');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9241;
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
(async () => {
  const proc = spawn(chrome, ['--headless=new','--disable-gpu','--hide-scrollbars','--no-first-run','--remote-debugging-port=' + port, '--user-data-dir=' + process.env.TEMP + '/chrome-cdp-m6', '--window-size=1440,1000', 'about:blank'], { stdio: 'ignore' });
  await sleep(2500);
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
  const target = targets.find(t => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:3000/ru/events/romeo-i-dzhuletta-premiera-almaty' });
  await sleep(1500);
  const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result.result.value;
  await ev('document.getElementById("open-seat-modal").click()');
  await sleep(500);
  const before = await ev(`(() => { const b = document.querySelector('.seat-map-svg .seat[data-status="free"]'); return b ? { key: b.dataset.key, sector: b.dataset.sector, row: b.dataset.row, seat: b.dataset.seat, cls: b.getAttribute('class') } : null; })()`);
  console.log('before', JSON.stringify(before));
  await ev(`(() => { const b = document.querySelector('.seat-map-svg .seat[data-status="free"]'); if (b) b.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true; })()`);
  await sleep(400);
  const after = await ev(`JSON.stringify({ selected: document.querySelectorAll('.seat-map-svg .seat-selected').length, items: document.querySelectorAll('.seat-sheet-item').length, sheetOpen: document.getElementById('seat-sheet').classList.contains('is-open'), total: document.getElementById('seat-sheet-total').textContent, seats: document.getElementById('seats-input').value, btnDisabled: document.getElementById('seat-checkout-btn').disabled })`);
  console.log('after', after);
  ws.close(); proc.kill();
})().catch(e => { console.error(e); process.exit(1); });
