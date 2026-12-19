const { spawn } = require('child_process');
const fs = require('fs');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const out = 'C:/Users/manul/Desktop/сайттт/screenshots';
const port = 9231;
const url = 'http://127.0.0.1:3000/ru/events/romeo-i-dzhuletta-premiera-almaty';
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

(async () => {
  const proc = spawn(chrome, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + process.env.TEMP + '/chrome-cdp-ux',
    '--window-size=1440,1000', 'about:blank',
  ], { stdio: 'ignore' });
  await sleep(2500);
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
  const target = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  const shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    if (r.result && r.result.data) fs.writeFileSync(out + '/ux-' + name + '.png', Buffer.from(r.result.data, 'base64'));
    console.log('shot', name);
  };
  const errors = [];
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception || {}).description);
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text);
  });

  await send('Page.navigate', { url });
  await sleep(1800);
  await shot('01-event');
  console.log('modal hidden before click:', await evalJs('document.getElementById("seat-modal").hidden'));

  await evalJs('document.getElementById("open-seat-modal").click()');
  await sleep(900);
  console.log('modal open after click:', await evalJs('!document.getElementById("seat-modal").hidden && document.getElementById("seat-modal").classList.contains("is-open")'));
  console.log('body locked:', await evalJs('document.body.classList.contains("modal-open")'));
  await shot('02-modal');

  const picked = await evalJs(`(() => {
    const seats = [...document.querySelectorAll('.seat[data-status="free"]')].slice(0, 2).map((s) => { s.dispatchEvent(new MouseEvent('click', { bubbles: true })); return s.dataset.key; });
    return JSON.stringify(seats);
  })()`);
  console.log('clicked seats:', picked);
  await sleep(800);
  console.log('sheet open:', await evalJs('!document.getElementById("seat-sheet").hidden && document.getElementById("seat-sheet").classList.contains("is-open")'));
  console.log('sheet total:', await evalJs('document.getElementById("seat-sheet-total").textContent'));
  console.log('breakdown:', await evalJs('document.getElementById("seat-sheet-breakdown").textContent'));
  console.log('items:', await evalJs('document.querySelectorAll(".seat-sheet-item").length'));
  console.log('seats input:', await evalJs('document.getElementById("seats-input").value'));
  await shot('03-sheet');

  await evalJs('document.querySelectorAll(".seat-sheet-item .seat-sheet-remove")[0].click()');
  await sleep(500);
  console.log('items after remove:', await evalJs('document.querySelectorAll(".seat-sheet-item").length'));
  await evalJs('document.querySelector(".seat-sheet-item .seat-sheet-remove").click()');
  await sleep(700);
  console.log('sheet hidden after removing all:', await evalJs('document.getElementById("seat-sheet").hidden'));
  console.log('seats input after clear:', JSON.stringify(await evalJs('document.getElementById("seats-input").value')));

  await evalJs('document.getElementById("seat-modal-back").click()');
  await sleep(600);
  console.log('modal hidden after back:', await evalJs('document.getElementById("seat-modal").hidden'));
  console.log('body unlocked:', await evalJs('!document.body.classList.contains("modal-open")'));

  // flow to checkout
  await evalJs('document.getElementById("open-seat-modal").click()');
  await sleep(500);
  await evalJs(`(() => { const s = document.querySelector('.seat[data-status="free"]'); s.dispatchEvent(new MouseEvent('click', { bubbles: true })); })()`);
  await sleep(400);
  const checkout = await evalJs('(async () => { const r = await fetch(document.getElementById("seat-form").action + "?" + new URLSearchParams(new FormData(document.getElementById("seat-form")))); return r.status + " " + (document.body ? "" : ""); })()');
  console.log('checkout fetch status:', checkout);

  console.log('JS errors:', errors.length ? JSON.stringify(errors) : 'none');
  ws.close(); proc.kill();
})().catch((e) => { console.error(e); process.exit(1); });
