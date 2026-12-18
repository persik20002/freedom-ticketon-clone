const fs = require('fs');
for (const k of ['humour','concert','sport','cinema']) {
  console.log('\n===== ' + k + ' =====');
  try {
    const info = JSON.parse(fs.readFileSync(`.tools/scheme-${k}-info.json`, 'utf8'));
    console.log('info: hall_id', info.hall_id, 'venue_id', info.venue_id, 'requires_hall_version', info.requires_hall_version, 'coordinate_system', info.coordinate_system, 'tariffs', (info.tariffs||[]).length);
  } catch (e) { console.log('info parse fail', e.message); }
  try {
    const st = JSON.parse(fs.readFileSync(`.tools/scheme-${k}-hall-static.json`, 'utf8'));
    const dy = JSON.parse(fs.readFileSync(`.tools/scheme-${k}-hall-dynamic.json`, 'utf8'));
    const dm = new Map((dy.sectors||[]).map(x => [x.id, x]));
    console.log('sectors:', (st.sectors||[]).length);
    for (const s of (st.sectors||[]).slice(0, 30)) { const d = dm.get(s.id) || {}; console.log(`  - ${s.name} | seats=${d.total_count ?? '?'} | unbound=${s.is_unbound_seats} | tariffs=${(s.tariffs||[]).join(',')}`); }
  } catch (e) { console.log('static parse fail', e.message, fs.readFileSync(`.tools/scheme-${k}-hall-static.json`, 'utf8').slice(0, 120)); }
}
