const fs = require('fs');
const zlib = require('node:zlib');
const path = require('path');
const base = path.join(process.env.DSH_HOME, 'sessions');
function walk(dir, out = []) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p, out); else if (e.name.endsWith('.zstd')) out.push(p); } return out; }
const files = walk(base).filter(f => f.includes('session-65d39628'));
console.log('files', files);
for (const f of files) {
  try {
    const buf = fs.readFileSync(f);
    const raw = zlib.zstdDecompressSync ? zlib.zstdDecompressSync(buf) : null;
    if (!raw) { console.log('no zstd in node'); break; }
    const text = raw.toString('utf8');
    const first = text.split('\n')[0];
    console.log('first line:', first.slice(0, 600));
    const headerMatch = text.match(/"header":\{[^}]*\}/);
    console.log('header:', headerMatch ? headerMatch[0] : 'not found');
  } catch (e) { console.log('err', e.message); }
}
