const fs = require('fs');
module.exports = async () => {
  let all = '';
  for (const f of fs.readdirSync('/tmp').filter((x) => /^zzheap-/.test(x))) all += fs.readFileSync(`/tmp/${f}`, 'utf8');
  fs.writeSync(1, all.replace(/^(?=.)/gm, 'HEAP '));
};
