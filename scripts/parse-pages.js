const fs = require('fs');
const dir = '.tools';
for (const f of ['standup.html','sports.html','cinema.html','concert-event.html']) {
  const t = fs.readFileSync(dir + '/' + f, 'utf8');
  const links = [...new Set([...t.matchAll(/href="(\/[a-z-]+\/event\/[^"#?]+)"/g)].map(m => m[1]))].slice(0, 6);
  const sid = [...new Set([...t.matchAll(/session_id:(\d+)/g)].map(m => m[1]))].slice(0, 4);
  const eid = t.match(/event_id:(\d+)/);
  console.log('==', f, 'len', t.length, 'event_id', eid && eid[1], 'session_ids', sid.join(','));
  console.log('  links:', links.join(' '));
}
