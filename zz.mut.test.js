/** @jest-environment node */
// Throwaway: undoes one part at a time and runs the suite that must turn red. Never committed.
const { spawnSync } = require('child_process'); const fs = require('fs');
const T = 'src/__tests__/inviteStripeStop.table.test.tsx', P = 'src/__tests__/inviteStripeStop.phone.test.tsx', N = 'src/navigation/__tests__/getPaidWayBack.test.tsx';
const M = JSON.parse(fs.readFileSync('zz.mut.json', 'utf8'));
jest.setTimeout(1500000);
const run = (specs) => { const r = spawnSync('npx', ['jest', '--testPathIgnorePatterns', '/node_modules/', 'zz.mut', '--', ...specs], { encoding: 'utf8', maxBuffer: 1e9 }); const out = (r.stdout + r.stderr).replace(/\x1b\[[0-9;]*m/g, ''); return { red: r.status !== 0, tests: (out.match(/^Tests:.*$/m) || ['no tests'])[0], first: [...new Set((out.match(/^ {2}● (?!Console).*$/gm) || []))].slice(0, 3) }; };
it('every part is held', () => {
  const lines = [];
  for (const [name, file, from, to, spec] of M) {
    const s = fs.readFileSync(file, 'utf8');
    if (s.split(from).length !== 2) { lines.push(`NOT APPLIED ${name}`); continue; }
    fs.writeFileSync(file, s.replace(from, () => to));
    const { red, tests, first } = run((spec || 'T').split(' ').map((k) => ({ T, P, N }[k] || k)));
    fs.writeFileSync(file, s);
    lines.push(`${red ? 'RED ' : 'GREEN'} ● ${name} | ${tests} | ${first.join(' ;; ')}`);
  }
  const bad = lines.filter((l) => !l.startsWith('RED '));
  throw new Error(`specs:\nPASS MUTANTS ${lines.length}, not red ${bad.length}\n${lines.map((l) => `PASS ${l}`).join('\n')}\n`);
});
