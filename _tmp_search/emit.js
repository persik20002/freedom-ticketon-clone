const fs = require('fs');
const asar = String.raw`C:\Users\manul\AppData\Local\Programs\GhostMetal\resources\app.asar`;
const fd = fs.openSync(asar, 'r');
const b = Buffer.alloc(16); fs.readSync(fd, b, 0, 16, 0);
const jsonSize = b.readUInt32LE(12); const jb = Buffer.alloc(jsonSize); fs.readSync(fd, jb, 0, jsonSize, 16);
const header = JSON.parse(jb.toString('utf8'));
const baseOffset = 8 + b.readUInt32LE(4);
function find(p){let n=header;for(const part of p.split('/')){if(!n.files||!n.files[part])return null;n=n.files[part];}return n;}
const node = find('dsh/node_modules/@deepseek-ai/dsh-agent-loop/lib/index.js');
const buf = Buffer.alloc(node.size); fs.readSync(fd, buf, 0, node.size, baseOffset + Number(node.offset));
const t = buf.toString('utf8');
let idx = 0; let count = 0;
while ((idx = t.indexOf('session/event', idx)) >= 0 && count < 6) { console.log('---'); console.log(t.slice(Math.max(0, idx-260), idx+200).replace(/\s+/g, ' ')); idx += 12; count++; }
