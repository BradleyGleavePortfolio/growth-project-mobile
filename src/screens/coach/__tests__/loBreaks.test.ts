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


const probe = `${C}__tests__/loWeekProbe.test.tsx`;
const told = (what: string, { r, json, red }: ReturnType<typeof run>) => {
  for (const l of `${r.stdout}\n${r.stderr}`.split('\n').filter((x) => x.includes('LOPROBE S1') || x.includes('LOPROBE S2'))) say(`${what} ${l}`);
  say(`${what}: ${json?.numPassedTests} of ${json?.numTotalTests}; red: ${red.join(' | ').replace(/\s+/g, ' ').slice(0, 1500)}`);
  for (const t of json?.testResults ?? []) for (const a of t.assertionResults) if (a.status === 'failed') say(`  ${a.fullName} :: ${a.failureMessages.join(' ').replace(/\x1b\[[0-9;]*m/g, '').replace(/\s+/g, ' ').slice(0, 500)}`);
};
it('head', () => told('HEAD', run([probe])));
it('b5 and the case S7', () => {
  const kept = readFileSync(WEEK, 'utf8');
  try { writeFileSync(WEEK, kept.replace(`&& p.is !== 'missed' && !(box`, `&& !(box`)); told('B5', run([probe], ['-t', 'S7'])); } finally { writeFileSync(WEEK, kept); }
});
it('the cure of S1', () => {
  const kept = readFileSync(PAGE, 'utf8');
  const from = kept.slice(kept.indexOf('    inFlight.current = true;\n    attach.mutate('), kept.indexOf('  const onCancel = () => {'));
  const to = `    answers.send(session.id, () => attach.mutateAsync({ id: session.id, input: { video_url: url } }),
      { tone: 'ok', text: url.startsWith('tel:') ? 'Phone number saved. Your client can call it from their session.' : 'Call link saved. Your client can open it from their session.' },
      (err) => calendarErrorMessage(err, 'save the call link', 'coach', 'save_link'),
      (n) => { if (n.tone === 'ok') delete keyboard.drafts.current[session.id]; const toPage = n.tone === 'error' && onAnswer; setMessage(toPage ? null : n.text); if (toPage) onAnswer(n); });
  };
`;
  if (!from.includes('onSettled')) throw new Error('not found');
  try {
    writeFileSync(PAGE, kept.replace(from, () => to));
    told('CURE', run([probe, ...suites, `${C}__tests__/coachSchedulingFixRound.test.tsx`, `${C}__tests__/coachCalendarStyleC.test.tsx`]));
  } finally { writeFileSync(PAGE, kept); }
});
