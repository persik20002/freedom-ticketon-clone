const fs = require('fs');
const asar = String.raw`C:\Users\manul\AppData\Local\Programs\GhostMetal\resources\app.asar`;
const fd = fs.openSync(asar, 'r');
const b = Buffer.alloc(16); fs.readSync(fd, b, 0, 16, 0);
const jsonSize = b.readUInt32LE(12); const jb = Buffer.alloc(jsonSize); fs.readSync(fd, jb, 0, jsonSize, 16);
const header = JSON.parse(jb.toString('utf8'));
const baseOffset = 8 + b.readUInt32LE(4);
const hits = [];
(function walk(node, prefix) {
  for (const [name, v] of Object.entries(node.files || {})) {
    const full = prefix ? prefix + '/' + name : name;
    if (v.files) walk(v, full);
    else if (/\.(js|mjs)$/.test(name) && v.size < 2_500_000 && /dsh\/node_modules\/@deepseek-ai\//.test(full) && !/node_modules\/@deepseek-ai\/[^/]+\/node_modules\//.test(full)) {
      try {
        const buf = Buffer.alloc(v.size); fs.readSync(fd, buf, 0, v.size, baseOffset + Number(v.offset));
        const t = buf.toString('utf8');
        if (t.includes("'session/event'") || t.includes('"session/event"')) hits.push(full);
      } catch {}
    }
  }
})(header, '');
console.log(hits.slice(0, 20).join('\n'));
