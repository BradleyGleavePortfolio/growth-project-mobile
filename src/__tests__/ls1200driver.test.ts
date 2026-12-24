/** @jest-environment node */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

jest.setTimeout(20 * 60 * 1000);
const T = 'src/screens/coach/__tests__/';
const PAGE = 'src/screens/coach/CoachBookingOptionsScreen.tsx';
const HOOK = 'src/hooks/useCalendar.ts';
const CACHE = 'src/services/queryClient.ts';
const RESTART = `${T}LS1200R2.saveAfterRestart.btest.test.tsx`;
const ATTACK = `${T}ls1200attack.test.tsx`;
const say = (line: string) => process.stderr.write(`\nOUT ${line}\n`);

function run(name: string, files: string[], change?: [file: string, from: string, to: string]) {
  const kept = change ? readFileSync(change[0], 'utf8') : '';
  if (change) {
    if (kept.split(change[1]).length !== 2) throw new Error(`${name}: found ${kept.split(change[1]).length - 1} times`);
    writeFileSync(change[0], kept.replace(change[1], () => change[2]));
  }
  try {
    const out = join(mkdtempSync(join(tmpdir(), 'ls1200-')), 'r.json');
    const env = { ...process.env };
    delete env.JEST_WORKER_ID;
    const child = spawnSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...files], { env, encoding: 'utf8', maxBuffer: 1 << 28 });
    const r = JSON.parse(readFileSync(out, 'utf8'));
    const red: string[] = r.testResults.flatMap((s: { assertionResults: { status: string; fullName: string }[]; message: string }) => (s.assertionResults.length ? s.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName) : [`SUITE ${s.message.slice(0, 400)}`]));
    say(`${name}: ${r.numPassedTests} green, ${red.length} red`);
    red.forEach((one) => say(`  red in ${name}: ${one}`));
    (child.stderr.match(/^OUT .*$/gm) ?? []).forEach((line) => say(`  ${line}`));
    if (!change) (child.stderr.match(/● [\s\S]*?(?=\n\s+at )/g) ?? []).slice(0, 8).forEach((m) => say(m.slice(0, 1800)));
    return red.length;
  } finally {
    if (change) writeFileSync(change[0], kept);
  }
}
const reds: Record<string, number> = {};
const it_ = (name: string, files: string[], change?: Parameters<typeof run>[2]) => it(name, () => { reds[name] = run(name, files, change); expect(reds[name]).toBeGreaterThanOrEqual(0); });

it_('head, closed app', [RESTART]);
it_('head, attack', [ATTACK]);
it_('closed app, without the scope', [RESTART], [HOOK, "    scope: { id: 'bookingOptions' },\n", '']);
it_('closed app, fix: no saved mutation comes back', [RESTART, 'src/services/__tests__/persistedQueryCache', 'src/services/__tests__/queryCache', 'src/services/__tests__/queryClient'], [CACHE, 'hydrate(client, persisted.clientState);', 'hydrate(client, { ...persisted.clientState, mutations: [] });']);
it_('M1 the page is not filled with the answer', [`${T}coachHoursPage.test.tsx`, `${T}coachBookingOptions.test.tsx`], [PAGE, '        filled.current = saved;\n        setDraft(draftFromOptions(saved));', '        filled.current = saved;']);
it_('M2 a refused save counts as saved', [`${T}coachBookingOptions.test.tsx`], [PAGE, '        const field = serverFieldError(err);', '        filled.current = result.options;\n        const field = serverFieldError(err);']);
it_('M3 only the first time holds its AM or PM', ['src/screens/coach/calendar/__tests__/hoursWeek.test.ts'], ['src/screens/coach/calendar/hoursWeek.ts', '/ (?=[AP]M)/g', '/ (?=[AP]M)/']);
it_('M4 the standard options name the sixth rule to every server', [`${T}coachBookingOptions.test.tsx`], [PAGE, 'draft.cancelNotice === undefined ? undefined : defaults.cancel_notice_hours ?? 24;', 'defaults.cancel_notice_hours ?? 24;']);
