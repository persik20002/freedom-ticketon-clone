const fs = require('fs');
const asar = String.raw`C:\Users\manul\AppData\Local\Programs\GhostMetal\resources\app.asar`;
const fd = fs.openSync(asar, 'r');
const b = Buffer.alloc(16); fs.readSync(fd, b, 0, 16, 0);
const jsonSize = b.readUInt32LE(12); const jb = Buffer.alloc(jsonSize); fs.readSync(fd, jb, 0, jsonSize, 16);
const header = JSON.parse(jb.toString('utf8'));
const baseOffset = 8 + b.readUInt32LE(4);
let found = 0; let checked = 0;
(function walk(node, prefix) {
  for (const [name, v] of Object.entries(node.files || {})) {
    const full = prefix ? prefix + '/' + name : name;
    if (v.files) walk(v, full);
    else if (found < 8 && /\.(js|mjs)$/.test(name) && v.size < 1_200_000 && /dsh\/node_modules\/@deepseek-ai\/(dsh-[a-z-]+|cordis[^/]*)\/lib\//.test(full) && !/\/types\//.test(full)) {
      checked++;
      try { const buf = Buffer.alloc(v.size); fs.readSync(fd, buf, 0, v.size, baseOffset + Number(v.offset)); const t = buf.toString('utf8'); if (t.includes('ctx.effect(')) { console.log('uses ctx.effect:', full); found++; } } catch {}
    }
  }
})(header, '');
console.log('found', found, 'checked', checked);
