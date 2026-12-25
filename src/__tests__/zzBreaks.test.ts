// Sent through the lane only, never committed: undoes each condition of the change once and runs the cases that hold it.
import { execFileSync, spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
const at = (f: string) => path.resolve(__dirname, '../..', f);
const [UNIT, SUITE, PHONE] = ['src/utils/coach/__tests__/needsAnswerM.test.ts', 'src/screens/coach/lookup/__tests__/needsAnswerM.test.tsx', 'src/screens/coach/lookup/__tests__/needsAnswerMPhone.test.tsx'];
const REASON = 'src/screens/coach/home-v11/blockList.ts';
const [LIST, SCREEN, STORE, LOOKUP, NEEDS, HOOK, API] = ['src/screens/coach/lookup/NeedsYouList.tsx', 'src/screens/coach/lookup/ClientLookupScreen.tsx', 'src/store/doneMarksStore.ts', 'src/utils/coach/clientLookup.ts', 'src/utils/coach/needsYou.ts', 'src/screens/coach/home-v11/useCoachHomeV11.ts', 'src/services/api.ts'];
type Break = [name: string, tests: string[], edits: [file: string, from: string, to: string][]];
const NEWS = "  if (messages > 0) return { text: plural(messages, 'new message', 'new messages'), action: 'reply', ok: false };\n";
const WAITS = '  if (waiting[c.id]) return notAnswered(waiting[c.id]);\n';
const BREAKS: Break[] = [
  ['1 no reason of its own', [UNIT, SUITE], [[LOOKUP, WAITS, '']]],
  ['1b no time in the row', [SUITE, PHONE], [[LIST, 'const when = since ? alertWhen(since, now) : null;', 'const when = null;']]],
  ['2a the wait before new messages', [UNIT, SUITE], [[LOOKUP, NEWS + WAITS, WAITS + NEWS]]],
  ['2b the wait after new and quiet', [UNIT], [[LOOKUP, WAITS, ''], [LOOKUP, "  return { text, action: null, ok: line.tone === 'ok' };\n}", `${WAITS}  return { text, action: null, ok: line.tone === 'ok' };\n}`]]],
  ['2c a check-in hides the wait', [UNIT, SUITE], [[NEEDS, 'waiting[client.id] ? notAnswered(waiting[client.id]) : null;', 'null;']]],
  ['3 no order', [UNIT], [[NEEDS, '  routine.sort((a, b) => waitedSince(a) - waitedSince(b));', '  void waitedSince;']]],
  ['3b the shortest wait first', [UNIT], [[NEEDS, 'waitedSince(a) - waitedSince(b)', 'waitedSince(b) - waitedSince(a)']]],
  ['4 the short list not told', [SUITE], [[SCREEN, 'r: needsYouReason(c, unread, blockedIds, undefined, waiting)', 'r: needsYouReason(c, unread, blockedIds)']]],
  ['5a the blocked named', [SUITE], [[STORE, '      if (blockedIds.has(id)) continue;\n', '']]],
  ['5b the plain list told', [SUITE], [[SCREEN, "lookupReason(c, unread, 'recent')", "lookupReason(c, unread, 'recent', undefined, waiting)"]]],
  ['6a the row goes at the tap', [SUITE], [[SCREEN, '          routine={routine}\n', '']]],
  ['6b the marked still counted', [SUITE], [[SCREEN, 'areas={areasOf(waiting)}', 'areas={areasOf({ ...waiting, ...undo })}']]],
  ['6c the Home not told of the marks', [SUITE], [[HOOK, 'useWaiting(coachId, waits, blockedSet)', 'useWaiting(undefined, waits, blockedSet)']]],
  ['6d the row lower after Done', [PHONE], [[LIST, "actOver: { gap: 8, minHeight: 100,", "actOver: { gap: 8,"]]],
  ['7a Undo does nothing', [SUITE], [[SCREEN, 'else undoDone(coachId, c.id);', '']]],
  ['7b a second quick tap counts', [SUITE], [[LIST, '    if (quick(r.client.id)) return;\n', '']]],
  ['7c a second quick tap opens the chat', [SUITE], [[LIST, 'if (!quick(r.client.id)) p.onAction', 'p.onAction']]],
  ['7d the quick tap of one row holds the next', [SUITE], [[LIST, 'tapped.current.id === id && ', '']]],
  ['8a not sent when the coach leaves', [SUITE], [[SCREEN, "navigation.addListener('blur', () => sendDone(coachId))", "navigation.addListener('blur', () => undefined)"]]],
  ['8b not sent in the background', [SUITE], [[SCREEN, "if (state === 'background') sendDone(coachId);", 'void state;']]],
  ['8c sent when the app is only covered', [SUITE], [[SCREEN, "if (state === 'background') sendDone", "if (state !== 'active') sendDone"]]],
  ['8d not sent on a pull', [SUITE], [[SCREEN, '    sendDone(coachId); // a pull takes the rows with Undo away\n', '']]],
  ['8e sent again each time', [SUITE], [[STORE, '    if (sent) continue;\n', '']]],
  ['8f sent at the tap', [SUITE], [[SCREEN, 'if (done) markDone(coachId, c.id, waiting[c.id]);', 'if (done) { markDone(coachId, c.id, waiting[c.id]); sendDone(coachId); }']]],
  ['8g kept when the list goes', [SUITE], [[SCREEN, 'app.remove(); dropUnsent(coachId);', 'app.remove();']]],
  ['8h another body', [SUITE], [[API, '{ up_to_message_id: upToMessageId }', '{ message_id: upToMessageId }']]],
  ['9a a mark also for a newer message', [SUITE], [[STORE, '(w.lastId === m.to.lastId || Date.parse(w.lastAt) < Date.parse(m.to.lastAt)) && ', '']]],
  ['9b a mark not for an older message', [SUITE], [[STORE, ' || Date.parse(w.lastAt) < Date.parse(m.to.lastAt)', '']]],
  ['9c no last word for a later read', [SUITE], [[STORE, ' && (m.answered === undefined || began < m.answered)', '']]],
  ['9d the mark goes with the answer', [SUITE], [[STORE, '(marks) => ({ ...marks, [clientId]: { ...mine, answered: nextInOrder() } })', '(marks) => without(marks, clientId)']]],
  ['9e a failure keeps the mark', [SUITE], [[STORE, '() => settle((marks) => without(marks, clientId)),', '() => undefined,']]],
  ['9f a slow old answer lands', [SUITE], [[SCREEN, '    if (began < newest.current) return;\n', '']]],
  ['9g an old answer takes a newer mark', [SUITE], [[STORE, 'if (marksOf(coachId)[clientId] === mine) write', 'write']]],
  ['10 one box of marks for every coach', [SUITE], [[STORE, 'useDoneMarks.getState().byCoach[coachId]', 'useDoneMarks.getState().byCoach.all'], [STORE, '...byCoach, [coachId]: marks', '...byCoach, all: marks'], [STORE, 's.byCoach[coachId]', 's.byCoach.all']]],
  ['11a the half turns', [SUITE], [[LIST, '(!undo && (a.attention > 0 || a.routineCount === 0) ?', '(a.attention > 0 || a.routineCount === 0 ?']]],
  ['11b the page empties at 0', [SUITE], [[LIST, 'const some = a.total > 0 || undo;', 'const some = a.total > 0;']]],
  ['11c the half says nobody waits', [SUITE], [[LIST, 'body = routine.length === 0 ?', 'body = a.routineCount === 0 ?']]],
  ['12a Done lower than 44', [PHONE], [[LIST, 'done: { minHeight: 44,', 'done: { minHeight: 40,']]],
  ['12b Done nearer than 8', [PHONE], [[LIST, 'actOver: { gap: 8,', 'actOver: { gap: 4,']]],
  ['12c under each other where they wrap', [PHONE], [[LIST, '(wraps ? s.actBeside : s.actOver)', 's.actOver']]],
  ['12d Done at the right edge', [PHONE], [[LIST, "actBeside: { flexDirection: 'row-reverse',", "actBeside: { flexDirection: 'row',"]]],
  ['12e the new words cut after three lines', [PHONE], [[LIST, 'dotLine(text, tone, since ? 5 : 3)', 'dotLine(text, tone)']]],
  ['13a a map that is a list', [UNIT], [[LOOKUP, " || Array.isArray(map)) return {};", ') return {};']]],
  ['13b any count', [UNIT], [[LOOKUP, "typeof x.count === 'number' && x.count > 0 && ", '']]],
  ['13c any since', [UNIT], [[LOOKUP, 'isTime(x.since) && ', '']]],
  ['13d any last_at', [UNIT], [[LOOKUP, 'isTime(x.last_at) && ', '']]],
  ['13e any id', [UNIT], [[LOOKUP, "typeof x.last_message_id === 'string' && x.last_message_id", 'true']]],
];
// The files of the change as they stood before it (a second red run of the cases, on the page's own code).
const WAS = [REASON, HOOK, SCREEN, LIST, API, LOOKUP, NEEDS];
jest.setTimeout(1_300_000);
it('each condition undone once', () => {
  const said: string[] = [];
  const lint = spawnSync('npx', ['eslint', ...WAS, STORE, UNIT, SUITE, PHONE, 'src/__tests__/memberContentAccess.test.tsx'], { cwd: at('.'), encoding: 'utf8' });
  said.push(`LINT rc ${lint.status} ${lint.stdout.slice(0, 5000)} ${lint.stderr.slice(0, 800)}`);
  const ALL = [UNIT, SUITE, PHONE];
  for (const [name, tests, edits] of [['nothing undone', ALL, []], ['the code before the change', ALL, []], ...BREAKS] as Break[]) {
    const old = name === 'the code before the change';
    const kept = new Map((old ? WAS : edits.map(([f]) => f)).map((f) => [f, fs.readFileSync(at(f), 'utf8')]));
    if (old) WAS.forEach((f, i) => fs.copyFileSync(at(`src/__tests__/zzBase/${i + 1}.txt`), at(f)));
    let missed = '';
    for (const [f, from, to] of edits) {
      const now = fs.readFileSync(at(f), 'utf8');
      if (now.split(from).length !== 2) { missed = `${f}: ${now.split(from).length - 1} places`; break; }
      fs.writeFileSync(at(f), now.replace(from, () => to));
    }
    if (!missed) {
      const out = at(`.breaks-${process.pid}.json`);
      try { execFileSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...tests], { cwd: at('.'), stdio: 'ignore', env: { ...process.env, JEST_WORKER_ID: undefined as never } }); } catch { /* red is what is asked for */ }
      const got = JSON.parse(fs.readFileSync(out, 'utf8')) as { numPassedTests: number; testResults: { message: string; assertionResults: { status: string; fullName: string }[] }[] };
      const red = got.testResults.flatMap((r) => r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName));
      said.push(`BREAK ${name}: ${red.length} red, ${got.numPassedTests} green`, ...red.slice(0, old ? 99 : 4).map((r) => `    ${r}`), ...(red.length ? [] : [`    NOTHING RED ${got.testResults.map((r) => r.message.slice(0, 300)).join(' ')}`]));
      if (old) said.push(...got.testResults.flatMap((r) => r.assertionResults.filter((a) => a.status === 'passed').map((a) => `    green: ${a.fullName}`)));
      fs.unlinkSync(out);
    } else said.push(`BREAK ${name}: NOT APPLIED ${missed}`);
    for (const [f, was] of kept) fs.writeFileSync(at(f), was);
  }
  process.stdout.write(`\n${said.join('\n')}\n`);
});
