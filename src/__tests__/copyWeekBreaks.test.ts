// @ts-nocheck
/** Throwaway: each part undone once; the case that turns red is named. */
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const D = 'src/screens/coach/programs/', E = D + 'ProgramEditorScreen.tsx', S = D + 'CopyWeekSheet.tsx', C = D + 'copyWeek.ts', A = 'src/api/programsApi.ts', H = 'src/hooks/useAutosave.ts', B = 'src/screens/coach/CoachWorkoutBuilderScreen.tsx';
const BREAKS: [string, string, string, string][] = [
  ['nothing', C, '', ''],
  ['1 the button in a read-only or archived program', E, '{editable && data.days.some(', '{data.days.some('],
  ['1 the button without a workout', E, '{editable && data.days.some((d) => d.week_index === at.week) ? (', '{editable ? ('],
  ['2 names are not drawn together', C, 'own[2] !== before[2] ? own[2] : name', 'own[2] !== before[2] ? name : name'],
  ['3 earlier empty weeks are suggested too', C, 'w > week && n === 0', 'w !== week && n === 0'],
  ['3 the question for a day this week rests on', C, '&& fills.has(d.day_index)', ''],
  ['4 All drops nothing but later', S, 'later.length >= 3', 'later.length >= 2'],
  ['5 the rest of the weeks never comes', S, 'useEffect(() => setWhole(true), []);', ''],
  ['5 the foot shrinks', S, 'foot: { flexShrink: 0,', 'foot: { flexShrink: 1, maxHeight: 90,'],
  ['5 three tiles a row at any text', S, 'Math.max(1, Math.min(3, Math.floor(', 'Math.max(3, Math.min(3, Math.floor('],
  ['6 no way to the length', S, 'close(onChangeLength)', 'close()'],
  ['7 two taps send twice', S, '    if (sending.current) return;\n    sending.current = true;', '    sending.current = true;'],
  ['7 a new key for each press', S, 'const one = unsure ?? {', 'const one = {'],
  ['7 a refusal holds the choice', S, 'setUnsure(unknown ? one : null);', 'setUnsure(one);'],
  ['(b) another choice is offered after a lost answer', S, 'const held = copying || unsure !== null;', 'const held = copying;'],
  ['(b) the program is not read after a lost answer', S, 'const found = unknown ? await findCopy(one).catch(() => null) : null;', 'const found = null as WeekCopied | null;'],
  ['(b) the page does not look before it offers another copy', E, 'void lookForCopy(() => setCopyFrom(at.week))', 'setCopyFrom(at.week)'],
  ['7 Back while it copies closes', S, 'if (!sending.current) then();', 'then();'],
  ['7 closed after a lost answer, nothing is read', E, '            void lookForCopy();\n', ''],
  ['7 replace is sent without the question', C, '> 0 ? choice : "keep" }', '> 0 ? choice : choice }'],
  ['7 the weeks go out from 1', A, '/weeks/${week}/copy`', '/weeks/${week + 1}/copy`'],
  ['7 the page stays on its week', E, 'setAt({ week: into[0], day: null });', ''],
  ['8 the line stays after a new version', E, '&& !(copied.undo && data.version > copied.undo.version)', ''],
  ['8 the line stays after leaving', E, 'return () => setCopied(null); //', '//'],
  ['8 Undone stays', E, 'setTimeout(() => setCopied(null), UNDONE_FOR)', 'setTimeout(() => undefined, UNDONE_FOR)'],
  ['8 a lost Undo is not looked up', E, 'sameDays(read.days, before)', '(false as boolean)'],
  ['8 Undo beside the words at any text', E, 'width / fontScale < UNDO_BESIDE', 'width < UNDO_BESIDE'],
  ['(a) a full week is counted', S, 'weeksWritten(program.days, week, body).slice(0, Math.max(1, answer.copy.copied))', 'body.into'],
  ['(c) a removed workout is no refusal', H, "(err.kind === 'forbidden' || err.kind === 'gone')", "err.kind === 'forbidden'"],
  ['(c) a removed workout reads as no access', B, "refused: isRemoved(autosave.refusal) ? 'removed' : !!autosave.refusal } : null, onPress", 'refused: !!autosave.refusal } : null, onPress'],
  ['(c) a removed workout keeps the coach from the other days', B, '(!!autosave.refusal && !isRemoved(autosave.refusal))', '!!autosave.refusal'],
  ['8 how many were kept is not said', E, 'copiedLine(week, into.length, copy.kept)', 'copiedLine(week, into.length, 0)'],
  ['9 the whole program is not copied', E, '            void duplicate();\n', ''],
  ['10 Support opens under the sheet', S, 'beforeStep={() => close()}', ''],
  ['10 a refusal lets go of what was picked', S, 'setUnsure(unknown ? one : null);', 'setUnsure(unknown ? one : null); setPicks(new Set());'],
  ['11 picked is not said', S, '${picked ? ", picked" : ""}', ''],
  ['11 the line is not said on an iPhone', E, 'AccessibilityInfo.announceForAccessibility(text), 600', 'undefined, 600'],
  ['C1 the line ends as before', E, 'const more = !over && end - whole > layout.gutter ? whole + NUMBER_STEP - end : 0;\n  const last = over ? end : more > 0 ? whole + NUMBER_STEP : whole;', 'const more = 0;\n  const last = !over && end - whole <= layout.gutter ? whole : end;'],
  ['N1 the arrow is not really off', E, '        disabled={off}\n', ''],
  ['N2 the notice again at each layout', E, '    justArchived.current = false;\n', ''],
];
const OTHERS = [`${D}__tests__/programsScreens.test.tsx`, `${D}__tests__/programsFixRound.test.tsx`, 'src/components/coach/ai-entry/__tests__/weekAiLost.test.tsx', 'src/components/coach/ai-entry/__tests__/aiEntry.test.tsx',
  'src/components/ai/__tests__/coachAiConsent152.test.tsx', 'src/api/__tests__/programsApi.test.ts', 'src/services/__tests__/queryCacheErrorReaders.test.ts', 'src/__tests__/copyVoice.guard.test.ts', 'src/__tests__/schemePanels994.test.tsx',
  'src/__tests__/screenAreaCensus.test.ts', 'src/__tests__/workoutBuilderAccess.test.tsx', 'src/__tests__/quietLuxuryDoctrine.test.ts', 'src/theme/__tests__/graphiteText.test.ts', 'src/__tests__/boneSwapGuard.test.ts', 'src/__tests__/keyboardSafeSheets.test.tsx', 'src/__tests__/oldWorkoutPagesCut.test.ts', 'src/navigation/__tests__/reachabilityGates.test.ts', 'src/navigation/__tests__/walkMendsM.programBars.test.tsx'];
let clean = true;
const run = (name: string) => {
  const own = ['copyWeek.test.ts', 'copyWeekPage.test.tsx'].map((f) => `${D}__tests__/${f}`), page = `${D}__tests__/programPageStyleC.test.tsx`, c = ['src/hooks/__tests__/useAutosave.test.tsx', 'src/__tests__/coachWorkoutBuilderAutosave.test.tsx', 'src/screens/coach/__tests__/builderTop.test.tsx'];
  const specs = name === 'nothing' ? [...own, page, ...c, ...OTHERS] : /^[CN]\d/.test(name) ? [page] : /^\(c/.test(name) ? c : own;
  let out = '';
  try { out = execFileSync('npx', ['jest', '--json', '--silent', '--testTimeout=20000', ...specs], { encoding: 'utf8', maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'ignore'], timeout: 230000 }); } catch (e) { out = String((e as { stdout: string }).stdout ?? ''); }
  try {
    const r = JSON.parse(out.slice(out.indexOf('{')));
    if (name === 'nothing') for (const t of r.testResults as { message: string; name: string; status: string; assertionResults: { status: string; fullName: string; failureMessages: string[] }[] }[]) {
      if (t.status !== 'passed' && !t.assertionResults.some((a) => a.status === 'failed')) process.stdout.write(`##[error]SUITE ${t.name.split('/').pop()} ${t.message.replace(/\x1b\[[0-9;]*m/g, '').split('\n').slice(0, 12).join(' / ').slice(0, 700)}\n`);
      for (const a of t.assertionResults.filter((x) => x.status === 'failed')) process.stdout.write(`##[error]RED ${a.fullName.slice(0, 150)} >> ${a.failureMessages.join(' ').replace(/\x1b\[[0-9;]*m/g, '').split('\n').filter((l) => l.trim()).slice(0, 14).join(' / ').slice(0, 900)}\n`);
    }
    return { total: r.numTotalTests as number, red: (r.testResults as { assertionResults: { status: string; fullName: string; failureMessages: string[] }[]; message: string; name: string }[]).flatMap((t) => t.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName)) };
  } catch { return { total: -1, red: ['no result'] }; }
};
const said: string[] = [];
const AGAIN = /^(nothing|7 two taps|\(b\) the program is not read|7 the weeks go out|10 Support)/;
it.each(BREAKS.filter(([name]) => AGAIN.test(name)))('%s', (name, file, from, to) => {
  if (!clean) return;
  const was = readFileSync(file, 'utf8');
  if (from && was.split(from).length !== 2) throw new Error(`NOT FOUND ONCE ${name}`);
  if (from) writeFileSync(file, was.replace(from, () => to));
  let r; try { r = run(name); } finally { writeFileSync(file, was); }
  if (name === 'nothing') clean = r.red.length === 0;
  said.push(`${name}: ${r.red.length} of ${r.total} red: ${r.red.slice(0, 3).map((x) => x.slice(0, 110)).join(' | ')}`);
  if (name === 'nothing' ? r.red.length > 0 : r.red.length === 0) throw new Error(`${name === 'nothing' ? 'RED' : 'STILL GREEN'} ${said[said.length - 1]}`);
}, 260000);
afterAll(() => { for (const s of said) process.stdout.write(`##[error]B ${s}\n`); });
