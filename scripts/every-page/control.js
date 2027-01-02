// Throwaway, never merged. The control server beside the phone: hands the driver in the app (src/everyPage/driver.ts) one command after the other.
'use strict';
const http = require('node:http');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let waiting = null; // the app's open question
let n = 0;
const line = []; const open = new Map(); let lastSeen = 0;
const hand = () => { if (waiting && line.length) { const c = line.shift(); const w = waiting; waiting = null; w(c); } };
http.createServer((q, s) => {
  const u = new URL(q.url, 'http://x'); const path = u.pathname.replace(/^\/__walk/, '');
  const json = (d) => { s.writeHead(200, { 'content-type': 'application/json' }); s.end(JSON.stringify(d)); };
  lastSeen = Date.now();
  if (path === '/next') { waiting?.(null); let over = false; const t = setTimeout(() => { if (!over) { over = true; if (waiting === give) waiting = null; json(null); } }, 20000); const give = (c) => { if (over) { if (c) line.unshift(c); return; } over = true; clearTimeout(t); json(c); }; waiting = give; s.on('close', () => { if (!over) { over = true; clearTimeout(t); if (waiting === give) waiting = null; } }); hand(); return; }
  if (path === '/done') { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => { const k = Number(u.searchParams.get('n')); open.get(k)?.(JSON.parse(b)); open.delete(k); json({}); }); return; }
  s.writeHead(404); s.end();
}).listen(Number(process.env.WALK_PORT || 8769), '127.0.0.1');
/** One command; a command that gets no answer says the app froze or is gone. */
function cmd(what, args = {}, ms = 45000) {
  const c = { n: ++n, do: what, ...args };
  return new Promise((ok) => { const t = setTimeout(() => { open.delete(c.n); const i = line.indexOf(c); if (i >= 0) line.splice(i, 1); ok({ ok: false, gone: true, error: 'no answer from the app' }); }, ms); open.set(c.n, (r) => { clearTimeout(t); ok(r); }); line.push(c); hand(); });
}
module.exports = { cmd, wait, seen: () => lastSeen };
