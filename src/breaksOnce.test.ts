/** Throwaway: each part undone once; the case that turns red is named. */
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const S = 'src/screens/coach/several/', B = 'src/screens/coach/broadcasts/', L = 'src/screens/coach/lookup/ClientLookupScreen.tsx', U = 'src/utils/coach/clientLookup.ts';
const K = S + 'usePickedLook.ts', C = B + 'BroadcastComposerScreen.tsx', A = S + 'AskCheckInScreen.tsx', P = S + 'PickedTo.tsx', X = S + 'SelectClientsScreen.tsx';
const BREAKS: [string, string, string, string][] = [
  ['nothing', L, '', ''],
  ['the short list says it, the picking does not', X, 'undefined, short ? unanswered : undefined).text', 'undefined).text'],
  ['the long list does not say it, the picking does', X, 'short ? unanswered : undefined).text', 'unanswered).text'],
];
const run = () => {
  let out = '';
  try { out = execFileSync('npx', ['jest', '--json', '--silent', '--testTimeout=20000', ...['several.test.ts', 'severalWalk.test.tsx', 'lsAttack.test.tsx'].map((f) => `${S}__tests__/${f}`)], { encoding: 'utf8', maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'ignore'], timeout: 200000 }); } catch (e) { out = String((e as { stdout: string }).stdout ?? ''); }
  try {
    const r = JSON.parse(out.slice(out.indexOf('{')));
    return { total: r.numTotalTests as number, red: (r.testResults as { assertionResults: { status: string; fullName: string }[] }[]).flatMap((t) => t.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName)) };
  } catch { return { total: -1, red: ['no result'] }; }
};
const said: string[] = [];
it.each(BREAKS)('%s', (name, file, from, to) => {
  const was = readFileSync(file, 'utf8');
  if (from && was.split(from).length !== 2) throw new Error(`NOT FOUND ONCE ${name}`);
  if (from) writeFileSync(file, was.replace(from, () => to));
  const old = name === 'ROUND ONE' ? (JSON.parse(readFileSync('src/roundOne.json', 'utf8')) as Record<string, string>) : {};
  const kept = Object.fromEntries(Object.keys(old).map((f) => [f, readFileSync(f, 'utf8')]));
  for (const f of Object.keys(old)) writeFileSync(f, old[f]);
  let r; try { r = run(); } finally { writeFileSync(file, was); for (const f of Object.keys(kept)) writeFileSync(f, kept[f]); }
  said.push(`${name}: ${r.red.length} of ${r.total} red: ${(name === 'ROUND ONE' ? r.red : r.red.slice(0, 3)).join(' | ')}`);
  if (name === 'nothing' ? r.red.length > 0 : r.red.length === 0) throw new Error(`${name === 'nothing' ? 'RED' : 'STILL GREEN'} ${said[said.length - 1]}`);
}, 240000);
afterAll(() => { for (const s of said) process.stdout.write(`##[error]B ${s}\n`); });
