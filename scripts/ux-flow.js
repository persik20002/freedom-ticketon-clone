const { spawn } = require('child_process');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9237;
const url = 'http://127.0.0.1:3000/ru/events/galym-kaliakbarov-stand-up-astana';
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
(async () => {
  const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--remote-debugging-port=' + port, '--user-data-dir=' + process.env.TEMP + '/chrome-cdp-ux7', '--window-size=390,844', 'about:blank'], { stdio: 'ignore' });
  await sleep(2200);
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const js = async (e) => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url });
  await sleep(1400);
  await js('document.getElementById("open-seat-modal").click()');
  await sleep(600);
  console.log('vertical scroll:', await js(`(() => { const b = document.querySelector('.seat-modal-body'); b.scrollTop = 99999; return JSON.stringify({ top: b.scrollTop, max: b.scrollHeight - b.clientHeight }); })()`));
  console.log('last seat reachable above sheet:', await js(`(() => {
    const seats = [...document.querySelectorAll('.seat[data-status="free"]')];
    const last = seats[seats.length - 1];
    const s = document.getElementById('seat-sheet');
    const r = last.getBoundingClientRect();
    return JSON.stringify({ seatTop: Math.round(r.top), seatBottom: Math.round(r.bottom), sheetTop: Math.round(s.getBoundingClientRect().top), vh: innerHeight });
  })()`));
  await js(`(() => { const seats = [...document.querySelectorAll('.seat[data-status="free"]')]; seats[seats.length - 1].dispatchEvent(new MouseEvent('click', { bubbles: true })); })()`);
  await sleep(500);
  console.log('sheet opened after bottom seat:', await js('document.getElementById("seat-sheet").classList.contains("is-open")'));
  console.log('last seat still visible:', await js(`(() => { const seats = [...document.querySelectorAll('.seat[data-status="free"]')]; const r = seats[seats.length-1].getBoundingClientRect(); const s = document.getElementById('seat-sheet').getBoundingClientRect(); return r.bottom <= s.top + 1; })()`));
  await js('document.getElementById("seat-checkout-btn").click()');
  await sleep(1600);
  console.log('navigated to:', await js('location.pathname + location.search'));
  ws.close(); proc.kill();
})().catch((e) => { console.error(e); process.exit(1); });
