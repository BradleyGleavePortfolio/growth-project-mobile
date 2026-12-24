const fs = require('fs'); const mark = process.env.LS_LOG + '.once26'; const first = !fs.existsSync(mark); fs.appendFileSync(mark, 'x'); fs.appendFileSync(process.env.LS_LOG, 'once26 ' + process.ppid + ' ' + process.pid + '\n');
it('once 26: red the first time it starts, green after', () => { expect(first).toBe(false); });
