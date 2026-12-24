/** @jest-environment node */
// THROWAWAY, only on a lane branch: undoes one part at a time and runs the named suites; each must turn red.
const { readFileSync, writeFileSync, existsSync, unlinkSync } = require('fs');
const { spawnSync } = require('child_process');
const LIST = JSON.parse(readFileSync('zzMutants.json', 'utf8'));
it('every break turns a named case red', () => {
  const out = []; const began = Date.now();
  for (const m of LIST) {
    if (Date.now() - began > 14 * 60_000) { out.push(`MUTANT ${m.name} | NOT RUN, no time left`); continue; }
    const at = Date.now();
    const kept = {};
    for (const [file, from, to] of m.edits) {
      kept[file] = kept[file] ?? readFileSync(file, 'utf8');
      const now = readFileSync(file, 'utf8'); const n = now.split(from).length - 1;
      if (n !== 1) { out.push(`MUTANT ${m.name} | NOT APPLIED ${n}x: ${from.slice(0, 80)}`); }
      writeFileSync(file, now.replace(from, () => to));
    }
    if (existsSync('/tmp/zz.json')) unlinkSync('/tmp/zz.json');
    const r = spawnSync('npx', ['jest', '--ci', '--json', '--forceExit', '--outputFile=/tmp/zz.json', ...(m.only ? ['-t', m.only] : []), ...m.suites], { encoding: 'utf8', env: { ...process.env, JEST_WORKER_ID: undefined }, maxBuffer: 1 << 28, timeout: 170_000, killSignal: 'SIGKILL' });
    for (const f of Object.keys(kept)) writeFileSync(f, kept[f]);
    if (!existsSync('/tmp/zz.json')) { out.push(`MUTANT ${m.name} | NO RESULT after ${Math.round((Date.now() - at) / 1000)} s RED: ${(r.stderr.match(/✕.*/g) || []).join(' ; ').slice(0, 900)}`); continue; }
    const j = JSON.parse(readFileSync('/tmp/zz.json', 'utf8'));
    const red = j.testResults.flatMap((t) => t.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName));
    const broken = j.testResults.filter((t) => !t.assertionResults.length).map((t) => t.message.slice(0, 200));
    out.push(`MUTANT ${m.name} | ${red.length ? 'CAUGHT' : 'SURVIVED'} ${red.length} red of ${j.numTotalTests} (${j.numPassedTests} passed, ${Math.round((Date.now() - at) / 1000)} s)${broken.length ? ` BROKEN ${broken.join(' ')}` : ''}`, ...red.slice(0, 6).map((x) => `MUTANT    - ${x}`));
  }
  throw new Error(`TABLE\n${out.join('\n')}\n`);
}, 20 * 60 * 1000);
