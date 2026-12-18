const fs = require('fs');
const asar = String.raw`C:\Users\manul\AppData\Local\Programs\GhostMetal\resources\app.asar`;
const fd = fs.openSync(asar, 'r');
const b = Buffer.alloc(16); fs.readSync(fd, b, 0, 16, 0);
const jsonSize = b.readUInt32LE(12); const jb = Buffer.alloc(jsonSize); fs.readSync(fd, jb, 0, jsonSize, 16);
const header = JSON.parse(jb.toString('utf8'));
const baseOffset = 8 + b.readUInt32LE(4);
let shown = 0;
(function walk(node, prefix) {
  for (const [name, v] of Object.entries(node.files || {})) {
    const full = prefix ? prefix + '/' + name : name;
    if (v.files) walk(v, full);
    else if (shown < 4 && /\.js$/.test(name) && v.size < 1_500_000 && /dsh\/node_modules\/@deepseek-ai\/dsh-(agent|session|subagent)[^/]*\/lib\/index\.js$/.test(full)) {
      try { const buf = Buffer.alloc(v.size); fs.readSync(fd, buf, 0, v.size, baseOffset + Number(v.offset)); const t = buf.toString('utf8'); const i = t.indexOf('delegationDepth'); if (i >= 0) { console.log('==', full); console.log(t.slice(Math.max(0, i-500), i+500).replace(/\s+/g, ' ')); shown++; } } catch {}
    }
  }
})(header, '');
