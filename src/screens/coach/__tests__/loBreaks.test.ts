/** Review of #1179, round 2 (LO lens): the probes, then one break after another in a child run of the suites that hold the page. Throwaway. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';

jest.setTimeout(1_300_000);
const C = 'src/screens/coach/';
const WEEK = `${C}calendar/WeekPage.tsx`;
const PAGE = `${C}CoachBookingInboxScreen.tsx`;
const CARD = `${C}calendar/RequestCard.tsx`;
const run = (files: string[], more: string[] = []) => {
  const out = '/tmp/lo-out.json';
  writeFileSync(out, '');
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const r = spawnSync('npx', ['jest', '--ci', ...files, '--json', `--outputFile=${out}`, ...more], { encoding: 'utf8', maxBuffer: 1 << 28, env });
  type Out = { numTotalTests: number; numPassedTests: number; testResults: { name: string; message: string; assertionResults: { status: string; fullName: string; failureMessages: string[] }[] }[] };
  let json: Out | null = null; try { json = JSON.parse(readFileSync(out, 'utf8')) as Out; } catch { json = null; }
  return { r, json, red: (json?.testResults ?? []).flatMap((t) => [...t.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName), ...(t.assertionResults.length ? [] : [`NOT RUN ${t.name} ${t.message.slice(0, 400)}`])]) };
};
const say = (line: string) => process.stderr.write(`LOLINE ${line}\n`);
const suites = [`${C}__tests__/coachWeek.test.tsx`, `${C}__tests__/coachWeekGone.test.tsx`];
const lists = [`${C}calendar/__tests__/requestsSection.test.tsx`, `${C}calendar/__tests__/answersOnPhone.test.tsx`];

it('the probes at the head', () => {
  const files = [`${C}__tests__/loWeekProbe.test.tsx`, `${C}calendar/__tests__/loWeekPhone.test.tsx`, `${C}calendar/__tests__/loAnswersPhone.test.tsx`];
  const { r, json, red } = run(files);
  for (const l of `${r.stdout}\n${r.stderr}`.split('\n').filter((x) => x.includes('LOPROBE'))) say(l);
  say(`PROBES ${json?.numPassedTests} of ${json?.numTotalTests}`);
  for (const t of json?.testResults ?? []) for (const a of t.assertionResults) if (a.status === 'failed') say(`PROBE RED ${a.fullName} :: ${a.failureMessages.join(' ').replace(/\x1b\[[0-9;]*m/g, '').replace(/\s+/g, ' ').slice(0, 900)}`);
  for (const x of red.filter((n) => n.startsWith('NOT RUN'))) say(x.replace(/\n/g, ' '));
});

const BREAKS: [string, string, string, string, string[]][] = [
  ['b1 the gone row keeps its own standing', WEEK, `(out ? { ...p, is: 'coming' } : p)`, `p`, suites],
  ['b2 a cancel that was taken closes the row the coach is typing in', WEEK, `setOpen((other) => other ?? { p, at: 0, answer: n.text })`, `setOpen({ p, at: 0, answer: n.text })`, suites],
  ['b3 a session answered in today also stands under Past sessions', WEEK, `by === 'card' && !open.some`, `!open.some`, suites],
  ['b4 out of view the open row closes', WEEK, `setOpen((row) => (row?.answer ? null : row))`, `setOpen(null)`, suites],
  ['b5 a refusal stays under a row that says Missed', WEEK, `&& p.is !== 'missed' && !(box`, `&& !(box`, suites],
  ['b6 the word Mark done does not know that its answer is on its way', PAGE, `const busy = answers.onTheWay(session.id);`, `const busy = false;`, suites],
  ['b7 the refusal in the box is read aloud a second time', PAGE, `accessibilityLiveRegion={message ? 'polite' : 'none'}`, `accessibilityLiveRegion="polite"`, suites],
  ['b8 the failed line takes the room of its own words', CARD, `.padEnd(line.length)`, ``, lists],
];
it.each(BREAKS)('%s', (what, file, from, to, files) => {
  const kept = readFileSync(file, 'utf8');
  if (kept.split(from).length !== 2) throw new Error(`${what}: not once in ${file}`);
  try {
    writeFileSync(file, kept.replace(from, () => to));
    const { json, red } = run(files);
    say(`BREAK ${what}: ${red.length} red of ${json?.numTotalTests}: ${red.slice(0, 6).join(' | ')}`);
  } finally { writeFileSync(file, kept); }
});
