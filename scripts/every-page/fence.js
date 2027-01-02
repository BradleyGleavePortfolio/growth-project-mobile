// Throwaway, never merged. Every live address ends on this machine (/etc/hosts); whoever still knocks is written down here.
const net = require('node:net'); const fs = require('node:fs');
net.createServer((s) => { s.once('data', (d) => { const names = d.toString('latin1').match(/[a-z0-9-]+(\.[a-z0-9-]+)+\.?[a-z]{2,}/gi) || []; fs.appendFileSync(process.argv[2], `${new Date().toISOString()} somebody knocked: ${names.slice(0, 2).join(' ')}\n`); s.destroy(); }); s.on('error', () => {}); }).listen(443, () => fs.appendFileSync(process.argv[2], `${new Date().toISOString()} the fence stands\n`));
