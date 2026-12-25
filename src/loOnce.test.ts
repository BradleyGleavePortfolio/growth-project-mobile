/** Throwaway, LO round 1: the attack cases, then parts of the change undone once each. */
import { execFileSync } from 'child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'fs';
const S = 'src/screens/coach/several/';
const OWN = ['several.test.ts', 'severalWalk.test.tsx'].map((f) => `${S}__tests__/${f}`);
const run = (files: string[]) => {
  let out = '';
  try { out = execFileSync('npx', ['jest', '--json', '--silent', '--testTimeout=30000', ...files], { encoding: 'utf8', maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'ignore'], timeout: 500000 }); } catch (e) { out = String((e as { stdout: string }).stdout ?? ''); }
  try {
    const r = JSON.parse(out.slice(out.indexOf('{')));
    return { total: r.numTotalTests as number, red: (r.testResults as { message: string; assertionResults: { status: string; fullName: string; failureMessages: string[] }[] }[]).flatMap((t) => [...(t.assertionResults.length ? [] : [`SUITE ${t.message.slice(0, 900)}`]), ...t.assertionResults.filter((a) => a.status === 'failed').map((a) => `${a.fullName} :: ${a.failureMessages.join(' ').replace(/\x1b\[[0-9;]*m/g, '').slice(0, 420).replace(/\n/g, ' ')}`)]) };
  } catch { return { total: -1, red: [`no result ${out.slice(0, 500)}`] }; }
};
const say = (s: string) => process.stdout.write(`##[error]LO ${s.replace(/\n/g, ' ')}\n`);
it('the attack', () => {
  if (existsSync('/tmp/lo-seen.txt')) rmSync('/tmp/lo-seen.txt');
  for (const f of ['loAttack.test.tsx', 'loPhone.test.tsx']) {
    const r = run([`${S}__tests__/${f}`]);
    say(`${f}: ${r.red.length} of ${r.total} red`);
    r.red.forEach((x) => say(`RED ${x}`));
  }
  readFileSync('/tmp/lo-seen.txt', 'utf8').split('\n').filter(Boolean).forEach((l) => say(`SAW ${l}`));
}, 1200000);
it.each([
  ['a second answer sends while the first is on its way', 'src/screens/coach/broadcasts/useBroadcastSend.ts', '    if (busy.current) return;\n', ''],
  ['who left the list stays picked', `${S}SelectClientsScreen.tsx`, 'const picked = picks.filter((id) => byId.has(id));', 'const picked = picks;'],
  ['a filter without its numbers shows its rows', `${S}SelectClientsScreen.tsx`, 'const shown = waiting || missing ? [] : rows;', 'const shown = rows;'],
  ['the new picks do not reach the pages under the picking', `${S}several.ts`, '? { ...r, params: { ...r.params, ids } } : r', '? r : r'],
  ['the line does not go away', 'src/screens/coach/lookup/ClientLookupScreen.tsx', 'navigation.setParams({ said: undefined }), 6000', 'undefined, 6000'],
])('undone: %s', (name, file, from, to) => {
  const was = readFileSync(file, 'utf8');
  if (was.split(from).length !== 2) throw new Error(`NOT FOUND ONCE ${name}`);
  writeFileSync(file, was.replace(from, () => to));
  let r; try { r = run(OWN); } finally { writeFileSync(file, was); }
  say(`UNDONE ${name}: ${r.red.length} of ${r.total} red: ${r.red.slice(0, 3).map((x) => x.split(' :: ')[0]).join(' | ')}`);
  expect(r.red.length).toBeGreaterThan(0);
}, 600000);
