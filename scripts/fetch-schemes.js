const fs = require('fs');
const path = require('path');
const dir = '.tools';
const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
// build cookie header from curl jar
const jar = fs.readFileSync(dir + '/ticketon-cookies.txt', 'utf8').split(/\r?\n/).filter(l => l && !l.startsWith('#') || l.startsWith('#HttpOnly_'));
const cookies = [];
for (const line of jar) {
  const clean = line.replace(/^#HttpOnly_/, '');
  const parts = clean.split('\t');
  if (parts.length >= 7) cookies.push(parts[5] + '=' + parts[6]);
}
const cookieHeader = cookies.join('; ');
async function get(url, json) {
  const res = await fetch(url, { headers: { 'user-agent': ua, 'accept': json ? 'application/json' : 'text/html', 'accept-language': 'ru', 'x-country-code': 'KZ', 'x-platform': 'ticketon', 'origin': 'https://ticketon.kz', 'referer': 'https://ticketon.kz/', 'cookie': cookieHeader } });
  return { status: res.status, text: await res.text() };
}
async function schemeFor(name, eventUrl) {
  const page = await get(eventUrl, false);
  const sid = (page.text.match(/session_id:(\d+)/) || [])[1];
  const eid = (page.text.match(/event_id:(\d+)/) || [])[1];
  console.log('==', name, 'page', page.status, 'len', page.text.length, 'event_id', eid, 'session_id', sid);
  if (!sid) return;
  const info = await get(`https://api-gw.ticketon.kz/event-widget/v1/session/${sid}/info`, true);
  let infoJ = null; try { infoJ = JSON.parse(info.text); } catch {}
  console.log('   info', info.status, infoJ ? `hall_id=${infoJ.hall_id} venue_id=${infoJ.venue_id} requires_hall_version=${infoJ.requires_hall_version} tariffs=${(infoJ.tariffs||[]).length}` : info.text.slice(0, 120));
  const st = await get(`https://api-gw.ticketon.kz/event-widget/v1/session/${sid}/hall/static`, true);
  const dy = await get(`https://api-gw.ticketon.kz/event-widget/v1/session/${sid}/hall/dynamic`, true);
  console.log('   static', st.status, 'len', st.text.length, 'dynamic', dy.status, 'len', dy.text.length);
  try {
    const s = JSON.parse(st.text); const d = JSON.parse(dy.text);
    const dm = new Map((d.sectors || []).map(x => [x.id, x]));
    console.log('   sectors:', (s.sectors || []).length);
    for (const sec of (s.sectors || []).slice(0, 25)) { const dd = dm.get(sec.id) || {}; console.log(`     - ${sec.name} | seats=${dd.total_count ?? '?'} | unbound=${sec.is_unbound_seats} | tariffs=${(sec.tariffs || []).join(',')}`); }
    fs.writeFileSync(path.join(dir, `scheme-${name}-static.json`), st.text);
    fs.writeFileSync(path.join(dir, `scheme-${name}-dynamic.json`), dy.text);
  } catch (e) { console.log('   parse error', e.message, st.text.slice(0, 150)); }
}
(async () => {
  await schemeFor('concert', 'https://ticketon.kz/concerts/event/tckt2-super-show-creative-almaty');
  await schemeFor('humour', 'https://ticketon.kz/stand-up/event/galym-kaliakbarov-solnyy-proverochnyy-astana-23dec');
  await schemeFor('sport', 'https://ticketon.kz/sports/event/hk-arlan-hk-torpedo-kokshetau');
  await schemeFor('cinema', 'https://ticketon.kz/cinema/event/znakomstvo-s-fakerami-novaya-glava');
})();
