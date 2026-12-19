const { spawn } = require('child_process');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9232;
const base = 'http://127.0.0.1:3000/ru/events/';
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

(async () => {
  const proc = spawn(chrome, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + process.env.TEMP + '/chrome-cdp-ux2',
    '--window-size=1440,1000', 'about:blank',
  ], { stdio: 'ignore' });
  await sleep(2200);
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
  const target = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map(); const net = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      net.push(m.params.response.status + ' ' + m.params.response.url);
    }
  };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const js = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) return 'ERR ' + r.result.exceptionDetails.text;
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');

  const report = async (label, url, width, height, mobile) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await send('Page.navigate', { url });
    await sleep(1400);
    await js('document.getElementById("open-seat-modal").click()');
    await sleep(600);
    const geometry = await js(`(() => {
      const modal = document.getElementById('seat-modal');
      const panel = document.querySelector('.seat-modal-panel');
      const body = document.querySelector('.seat-modal-body');
      const svg = document.querySelector('.seat-map-svg');
      const m = modal.getBoundingClientRect();
      const p = panel.getBoundingClientRect();
      const s = svg ? svg.getBoundingClientRect() : null;
      return JSON.stringify({
        vw: innerWidth, vh: innerHeight,
        modalCovers: Math.round(m.width) === innerWidth && Math.round(m.height) === innerHeight,
        panelCovers: Math.round(p.width) === innerWidth && Math.round(p.height) === innerHeight,
        svg: s ? { w: Math.round(s.width), h: Math.round(s.height), fits: s.width <= innerWidth + 1 } : null,
        docScrollW: document.documentElement.scrollWidth,
        bodyOverflow: getComputedStyle(document.body).overflow,
        horizScroll: document.documentElement.scrollWidth > innerWidth,
      });
    })()`);
    await js(`(() => { const s = document.querySelector('.seat[data-status="free"]'); s && s.dispatchEvent(new MouseEvent('click', { bubbles: true })); })()`);
    await sleep(500);
    const sheet = await js(`(() => {
      const el = document.getElementById('seat-sheet');
      const r = el.getBoundingClientRect();
      const b = document.getElementById('seat-checkout-btn').getBoundingClientRect();
      return JSON.stringify({
        visible: !el.hidden && el.classList.contains('is-open'),
        left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom), top: Math.round(r.top),
        within: r.left >= -1 && r.right <= innerWidth + 1,
        buyInside: b.bottom <= r.bottom + 1 && b.left >= r.left - 1,
        sheetH: Math.round(r.height), vh: innerHeight,
        bodyPadBottom: getComputedStyle(document.querySelector('.seat-modal-body')).paddingBottom,
      });
    })()`);
    console.log('== ' + label + ' ' + width + 'x' + height);
    console.log(' geometry:', geometry);
    console.log(' sheet:', sheet);
  };

  await report('desktop', base + 'romeo-i-dzhuletta-premiera-almaty', 1440, 1000, false);
  await report('mobile', base + 'romeo-i-dzhuletta-premiera-almaty', 390, 844, true);
  await report('mobile-humour', base + 'galym-kaliakbarov-stand-up-astana', 390, 844, true);
  await report('mobile-sport', base + 'hk-arlan-hk-gornyak-kokshetau', 390, 844, true);
  await report('mobile-concert', base + 'jaidarman-top-final-almaty', 390, 844, true);
  await report('desktop-cinema', base + 'duna-chast-tretya-almaty', 1280, 900, false);

  // buy card geometry
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: base + 'romeo-i-dzhuletta-premiera-almaty' });
  await sleep(1200);
  console.log('== buy card mobile');
  console.log(await js(`(() => {
    const card = document.querySelector('.event-buy-card');
    const btn = document.getElementById('open-seat-modal');
    const r = card.getBoundingClientRect(); const b = btn.getBoundingClientRect();
    return JSON.stringify({ cardW: Math.round(r.width), vw: innerWidth, btnW: Math.round(b.width), btnH: Math.round(b.height), overflowsX: document.documentElement.scrollWidth > innerWidth, stack: b.top > document.querySelector('.event-buy-date').getBoundingClientRect().bottom - 1 });
  })()`));

  console.log('network errors:', net.length ? JSON.stringify([...new Set(net)], null, 1) : 'none');
  ws.close(); proc.kill();
})().catch((e) => { console.error(e); process.exit(1); });
