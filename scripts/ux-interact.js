const { spawn } = require('child_process');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const out = 'C:/Users/manul/Desktop/сайттт/screenshots';
const port = 9233;
const url = 'http://127.0.0.1:3000/ru/events/galym-kaliakbarov-stand-up-astana';
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

(async () => {
  const proc = spawn(chrome, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + process.env.TEMP + '/chrome-cdp-ux3',
    '--window-size=390,844', 'about:blank',
  ], { stdio: 'ignore' });
  await sleep(2200);
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
  const target = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map(); const errors = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
  };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const js = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url });
  await sleep(1500);
  await js('document.getElementById("open-seat-modal").click()');
  await sleep(700);

  console.log('hint visible:', await js('getComputedStyle(document.querySelector(".seat-modal-scroll-hint")).display'));
  console.log('back focused:', await js('document.activeElement === document.getElementById("seat-modal-back")'));

  const scrollable = await js(`(() => { const b = document.querySelector('.seat-modal-body'); b.scrollLeft = 99999; return JSON.stringify({ scrollLeft: b.scrollLeft, max: b.scrollWidth - b.clientWidth }); })()`);
  console.log('body horizontally scrollable:', scrollable);

  // tap a seat at the right edge after scrolling
  const tapped = await js(`(() => {
    const b = document.querySelector('.seat-modal-body');
    const seats = [...document.querySelectorAll('.seat[data-status="free"]')];
    const right = seats.filter(s => s.getBoundingClientRect().left > innerWidth * 0.6).pop();
    const r = (right || seats[0]);
    r.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return (right ? 'right-edge ' : 'fallback ') + r.dataset.key;
  })()`);
  await sleep(600);
  console.log('seat selected while scrolled:', tapped, '| items:', await js('document.querySelectorAll(".seat-sheet-item").length'));
  console.log('body paddingBottom set:', await js('document.querySelector(".seat-modal-body").style.paddingBottom'));

  // keyboard selection
  const kb = await js(`(() => {
    const s = [...document.querySelectorAll('.seat[data-status="free"]')].pop();
    s.focus();
    const focused = document.activeElement === s;
    s.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    return focused;
  })()`);
  await sleep(500);
  console.log('keyboard focus+enter works:', kb, '| items:', await js('document.querySelectorAll(".seat-sheet-item").length'));
  console.log('aria-pressed set:', await js('document.querySelector(".seat-selected")?.getAttribute("aria-pressed")'));

  const shot1 = await send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync(out + '/ux-mobile-sheet.png', Buffer.from(shot1.result.data, 'base64'));

  // max seats, then remove all -> padding reset
  await js(`(() => { const free = [...document.querySelectorAll('.seat[data-status="free"]')].slice(0, 12); free.forEach(s => s.dispatchEvent(new MouseEvent('click', { bubbles: true }))); })()`);
  await sleep(500);
  console.log('items at max:', await js('document.querySelectorAll(".seat-sheet-item").length'));

  await js(`(() => { const b = document.getElementById('seat-sheet'); const r = b.getBoundingClientRect(); return JSON.stringify({ top: Math.round(r.top), vh: innerHeight, capped: r.height <= innerHeight * 0.7 + 1 }); })()`).then((v) => console.log('sheet capped at 70vh:', v));

  for (let i = 0; i < 12; i++) {
    const n = await js('document.querySelectorAll(".seat-sheet-item").length');
    if (!n) break;
    await js('document.querySelector(".seat-sheet-remove").click()');
    await sleep(350);
  }
  await sleep(700);
  console.log('after removing all -> hidden:', await js('document.getElementById("seat-sheet").hidden'), '| padding:', JSON.stringify(await js('document.querySelector(".seat-modal-body").style.paddingBottom')));

  // tab trap
  const trap = await js(`(() => {
    const back = document.getElementById('seat-modal-back'); back.focus();
    back.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }));
    return document.activeElement.id || document.activeElement.className;
  })()`);
  console.log('shift+tab from back wraps to:', trap);

  console.log('js errors:', errors.length ? JSON.stringify(errors) : 'none');
  ws.close(); proc.kill();
})().catch((e) => { console.error(e); process.exit(1); });
