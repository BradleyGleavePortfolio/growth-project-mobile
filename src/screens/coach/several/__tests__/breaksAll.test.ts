/** Throwaway: each part undone once; the case that turns red is named. */
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const S = 'src/screens/coach/several/', M = 'src/screens/coach/meals/MealPlanAssignScreen.tsx', P = 'src/screens/coach/programs/ProgramAssignScreen.tsx', G = S + 'giving.ts';
const BREAKS: [string, string, string, string][] = [
  ['nothing', G, '', ''],
  ['1 no row for a program', S + 'SeveralActionsScreen.tsx', "key: 'program'", "key: 'gone'"],
  ['2 an empty program can be tapped', S + 'SeveralChooseScreen.tsx', 'disabled={item.empty}', 'disabled={false}'],
  ['2 only the first page of programs', S + 'SeveralChooseScreen.tsx', 'if (hasNextPage && !isFetching && !isError)', 'if (1 > 2)'],
  ['2 a failed list reads as empty', S + 'SeveralChooseScreen.tsx', '!items && !list.reading ?', '1 > 2 ?'],
  ['3 everybody is shown at once', P, 'useState(!clientIds)', 'useState(true)'],
  ['3 the picked are not ticked', P, 'new Set(clientIds)', 'new Set()'],
  ['3 the picked get the old results', P, '(clientIds ? give() : void assign', '(1 > 2 ? give() : void assign'],
  ['4 who has it is asked for again', M, 'had: picked.filter((c) => c.had).map((c) => c.id)', 'had: []'],
  ['4 the number counts who has it', M, 'picked.filter((c) => !c.had)', 'picked'],
  ['4 limits do not stand first', M, 'a.place - b.place', '0'],
  ['4 the press does not wait for the limits', M, '!roster.data || roster.isError || !roster.isFetchedAfterMount', '1 > 2'],
  ['4 the lengths wrap again', M, 'scroll={!!clientIds}', 'scroll={false}'],
  ['6 a lost block stops the rest', G, 'refused = run.refusal(err);', "refused = run.refusal(err) ?? NO_ANSWER;"],
  ['6 all at once', G, 'chunkClientIds(ids)', '[ids]'],
  ['7 a refusal does not end the run', G, 'if (!refused) {', 'if (1 < 2) {'],
  ['7 the failed do not stand first', G, 'place(a.id) - place(b.id)', '0'],
  ['8 a second run beside the first', G, 'if (!find(key)?.going) void', 'void'],
  ['8 had it reads as given now', G, "if (before) return", 'if (1 > 2) return'],
  ['9 Try again for who left', G, "&& !GONE.includes(r.code ?? '')", ''],
  ['10 leaving counts as seen', G, 'going: { ids, upTo }, seen: false', 'going: { ids, upTo }, seen: true'],
  ['10 signing out does not end it', 'src/services/authActions.ts', "['giving', () => useGiving.setState({ runs: [] })]", "['giving', () => undefined]"],
  ['10 the line goes though someone failed', S + 'GivenLine.tsx', 'if (missed) return undefined;', ''],
  ['look: the button at the end does not wrap', S + 'PeopleRows.tsx', "flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end'", "alignItems: 'center'"],
];
const run = () => {
  let out = '';
  try { out = execFileSync('npx', ['jest', '--json', '--silent', '--testTimeout=20000', ...['giving.test.ts', 'severalGive.test.tsx', 'severalGivePhone.test.tsx'].map((f) => `${S}__tests__/${f}`)], { encoding: 'utf8', maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'ignore'], timeout: 200000 }); } catch (e) { out = String((e as { stdout: string }).stdout ?? ''); }
  try {
    const r = JSON.parse(out.slice(out.indexOf('{')));
    return { total: r.numTotalTests as number, red: (r.testResults as { assertionResults: { status: string; fullName: string; failureMessages: string[] }[] }[]).flatMap((t) => t.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName + ' :: ' + a.failureMessages.join(' ').slice(0, 500))) };
  } catch { return { total: -1, red: ['no result'] }; }
};
const said: string[] = [];
it.each(BREAKS)('%s', (name, file, from, to) => {
  const was = readFileSync(file, 'utf8');
  if (from && was.split(from).length !== 2) throw new Error(`NOT FOUND ONCE ${name}`);
  if (from) writeFileSync(file, was.replace(from, () => to));
  let r; try { r = run(); } finally { writeFileSync(file, was); }
  said.push(`${name}: ${r.red.length} of ${r.total} red: ${(name === 'nothing' ? r.red : r.red.map((x) => x.split(' :: ')[0]).slice(0, 2)).join(' | ')}`);
  if (name === 'nothing' ? r.red.length > 0 : r.red.length === 0) throw new Error(`${name === 'nothing' ? 'RED' : 'STILL GREEN'} ${said[said.length - 1]}`);
}, 240000);
afterAll(() => { for (const s of said) process.stdout.write(`##[error]B ${s.replace(/\n/g, ' ')}\n`); });
