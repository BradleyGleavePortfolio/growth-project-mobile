const fs = require('fs'); const mark = process.env.LS_LOG + '.once17'; const first = !fs.existsSync(mark); fs.appendFileSync(mark, 'x'); fs.appendFileSync(process.env.LS_LOG, 'once17 ' + process.ppid + ' ' + process.pid + '\n');
it('once 17: red the first time it starts, green after', () => { expect(first).toBe(false); });
