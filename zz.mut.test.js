/** @jest-environment node */
// Throwaway: undoes one part at a time, four copies of the tree side by side, and runs the suite that must turn red. Never committed to the job's branch.
const { spawn, execSync } = require('child_process'); const fs = require('fs'); const path = require('path');
const M = JSON.parse(fs.readFileSync('zz.mut.json', 'utf8')); const K = M.specs; const root = process.cwd();
jest.setTimeout(1400000);
const run = (cwd, specs) => new Promise((done) => { let out = ''; const p = spawn('node', ['node_modules/jest/bin/jest.js', '-w', '1', '--forceExit', ...specs], { cwd, env: { ...process.env, CI: '1' } });
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; }); p.on('close', (code) => { out = out.replace(/\x1b\[[0-9;]*m/g, ''); done({ red: code !== 0, tests: (out.match(/^Tests:.*$/m) || [`no tests: ${out.slice(-300)}`])[0], why: (out.match(/failed to run[\s\S]{0,900}/) || [""])[0].replace(/\n/g, " // "), first: [...new Set(out.match(/^ {2}● (?!Console).*$/gm) || [])].slice(0, 2) }); }); });
const say = (line) => fs.writeSync(1, `\n##[error]${line}\n`);
it('every part is held', async () => {
  const todo = [['0 nothing undone', null, '', '', Object.keys(K).join(' ')], ...M.parts]; const bad = [];
  await Promise.all([0, 1].map(async (n) => {
    const cwd = path.join(path.dirname(root), `copy${n}`);
    execSync(`mkdir -p ${cwd} && tar --exclude=./node_modules --exclude=./.git -cf - . | tar -xf - -C ${cwd} && ln -sfn ${root}/node_modules ${cwd}/node_modules`, { cwd: root });
    for (;;) {
      const next = todo.shift(); if (!next) return; const [name, file, from, to, spec] = next;
      let s; if (file) { s = fs.readFileSync(path.join(cwd, file), 'utf8'); if (s.split(from).length !== 2) { say(`NOT APPLIED ${name}`); bad.push(name); continue; } fs.writeFileSync(path.join(cwd, file), s.replace(from, () => to)); }
      const got = []; for (const k of spec.split(' ')) got.push(await run(cwd, [K[k][0], ...(K[k][1] ? ['-t', K[k][1]] : [])]));
      const red = got.some((g) => g.red); const tests = got.map((g) => g.tests).join(' / '); const first = got.flatMap((g) => [...g.first, g.why]);
      if (file) fs.writeFileSync(path.join(cwd, file), s);
      say(`${red ? 'RED' : 'GREEN'} part ${name} | ${tests} | ${first.join(' ;; ')}`); if (red !== !!file) bad.push(name);
    }
  }));
  expect(bad).toEqual([]);
});
