const fs = require('fs');
const dir = '.tools';
const st = JSON.parse(fs.readFileSync(dir + '/static.json', 'utf8'));
const dy = JSON.parse(fs.readFileSync(dir + '/dynamic.json', 'utf8'));
console.log('hall_version', st.hall_version_id, 'sectors', st.sectors.length);
const dynMap = new Map(dy.sectors.map(s => [s.id, s]));
for (const s of st.sectors) {
  const d = dynMap.get(s.id) || {};
  console.log(`${s.name} | seats=${d.total_count ?? '?'} busy=${d.total_busy ?? '?'} | tariffs=${(s.tariffs||[]).join(',')} | unbound=${s.is_unbound_seats}`);
}
