/** Throwaway: each part undone once; the case that turns red is named. */
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const S = 'src/screens/coach/several/', B = 'src/screens/coach/broadcasts/', L = 'src/screens/coach/lookup/ClientLookupScreen.tsx', U = 'src/utils/coach/clientLookup.ts';
const BREAKS: [string, string, string, string][] = [
  ['nothing', L, '', ''],
  ['a check-in goes out without its card', S + 'AskCheckInScreen.tsx', ", card: { type: 'check_in' } }", ' }'],
  ['the first words are asked about', S + 'AskCheckInScreen.tsx', 'body !== FIRST_WORDS && ', ''],
  ['changed words are not asked about', S + 'AskCheckInScreen.tsx', 'body.length > 0 && !sent', 'body.length > 9999 && !sent'],
  ['all out: Ask does not wait', S + 'AskCheckInScreen.tsx', 'disabled={count === 0}', 'disabled={false}'],
  ['no row for the check-in', S + 'SeveralActionsScreen.tsx', "    { key: 'check-in',", "    ...[] as Action[], ...(1 > 2 ? [] : []), { key: 'gone',"],
];
const run = () => {
  let out = '';
  try { out = execFileSync('npx', ['jest', '--json', '--silent', '--testTimeout=20000', ...['several.test.ts', 'severalWalk.test.tsx', 'severalPhone.test.tsx'].map((f) => `${S}__tests__/${f}`)], { encoding: 'utf8', maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'ignore'], timeout: 200000 }); } catch (e) { out = String((e as { stdout: string }).stdout ?? ''); }
  try {
    const r = JSON.parse(out.slice(out.indexOf('{')));
    return { total: r.numTotalTests as number, red: (r.testResults as { assertionResults: { status: string; fullName: string }[] }[]).flatMap((t) => t.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName)) };
  } catch { return { total: -1, red: ['no result'] }; }
};
const said: string[] = [];
it.each(BREAKS.filter((b) => b[0] !== 'only one name kept for who left'))('%s', (name, file, from, to) => {
  const was = readFileSync(file, 'utf8');
  if (from && was.split(from).length !== 2) throw new Error(`NOT FOUND ONCE ${name}`);
  if (from) writeFileSync(file, was.replace(from, () => to));
  let r; try { r = run(); } finally { writeFileSync(file, was); }
  said.push(`${name}: ${r.red.length} of ${r.total} red: ${r.red.slice(0, 3).join(' | ')}`);
  if (name === 'nothing' ? r.red.length > 0 : r.red.length === 0) throw new Error(`${name === 'nothing' ? 'RED' : 'STILL GREEN'} ${said[said.length - 1]}`);
}, 240000);
afterAll(() => { for (const s of said) process.stdout.write(`##[error]B ${s}\n`); });
