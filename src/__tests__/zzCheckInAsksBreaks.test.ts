// Sent through the lane only, never committed: undoes each part of the change once and runs the tests that hold it.
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
const at = (f: string) => path.resolve(__dirname, '../..', f);
const DIR = 'src/screens/coach/payments/contents/';
const [FORM, ASKS, QUESTION, WORDS] = [`${DIR}ContentAttachForm.tsx`, `${DIR}CheckInAsksSheet.tsx`, `${DIR}QuestionSheet.tsx`, `${DIR}messageWords.ts`];
const PAGES = '^(?!on the phone)';
type Break = [name: string, edits: [file: string, from: string, to: string][], only?: string];
const BREAKS: Break[] = [
  ['1a one own question called questions', [[ASKS, "own.length === 1 ? 'question' : 'questions'", "'questions'"]]],
  ['1b two own questions called question', [[ASKS, "own.length === 1 ? 'question' : 'questions'", "'question'"]]],
  ['1c no row for Right away', [[FORM, '{isMessage && (hasHour || isCheckIn) ? (', '{isMessage && hasHour ? (']]],
  ['1d the row for a message too', [[FORM, '{isCheckIn ? <AsksRow', '{isMessage ? <AsksRow']]],
  ['2 a tick that does not come back', [[ASKS, '(one === name ? !on : ask.includes(one))', '(one === name ? false : ask.includes(one))']]],
  ['3a the eleventh question', [[ASKS, 'const OWN_MAX = 10;', 'const OWN_MAX = 11;']]],
  ['3b the way it is answered left out', [[ASKS, 'accessibilityLabel={`${text}, ${howAnswered(kind)}`}', 'accessibilityLabel={text}']]],
  ['4a the switch turns on by itself with an own question', [[ASKS, 'if (questions) change({ own: questions });', "if (questions) change({ own: questions, when_done: 'send' });"]]],
  ['4b the page does not say what off means', [[ASKS, '{when_done ? null : <Text style={sheet.small}>{LEFT_OUT}</Text>}', '']]],
  ['4c the form says "not sent" though it is sent', [[FORM, "asks?.when_done === 'send' ? '' :", "false ? '' :"]]],
  ['4d turned off, still sent', [[ASKS, "(on ? { ...now, when_done: 'send' } : now)", "({ ...now, when_done: 'send' })"]]],
  ['5a Done with nothing on', [[ASKS, 'if (ask.length + own.length) return', 'return']]],
  ['5b the reason stays after the next pick', [[ASKS, '    setDraft((now) => ({ ...now, ...part }));\n    setError(null);', '    setDraft((now) => ({ ...now, ...part }));']]],
  ['6a a ready question without its way to answer', [[QUESTION, 'write(ready.text); setKind(ready.kind);', 'write(ready.text);']]],
  ['6b the ready ones in change too', [[QUESTION, '{was || text ? null : (', '{text && !was ? null : (']]],
  ['7 the still picture always in words', [[QUESTION, '<ClientSees kind={kind} text={text} />', '<ClientSees kind="words" text={text} />']]],
  ['8a the close sign keeps the changes', [[ASKS, 'onClose={settled(onClose)} button="Done"', 'onClose={settled(done)} button="Done"']]],
  ['8b the close sign of a question keeps its words', [[QUESTION, 'title="Your question" onClose={onClose}', 'title="Your question" onClose={save}']]],
  ['8c no way to remove one', [[QUESTION, '{was ? <TextLink label="Remove this question"', '{false ? <TextLink label="Remove this question"']]],
  ['9 a new question first', [[ASKS, '[...own, question]', '[question, ...own]']]],
  ['a1 a word in brackets let through', [[QUESTION, 'if (word) return', 'if (word && false) return']]],
  ['a2 the first name let through', [[WORDS, 'if (FIRST_NAME.has(word) || (curly !== undefined && word)) return', 'if (curly !== undefined && word && !FIRST_NAME.has(word)) return']]],
  ['a3 the advice of a message in a question', [[QUESTION, 'cannot be filled in inside a question. Take the brackets out.', "cannot be filled in. Write {first name} for the client's name, or take the brackets out."]]],
  ['b1 the first suggestion sent', [[ASKS, 'onDone(isFirst(draft) ? undefined : draft)', 'onDone(draft)']]],
  ['b2 the picks lost with another time', [[FORM, '(isCheckIn && asks ? {', '(isCheckIn && asks && (!content || content.cadence_kind === when.kind) ? {']]],
  ['b3 a message asks', [[FORM, '(isCheckIn && asks ? {', '(asks ? {']]],
  ['b4 null in the place of nothing', [[FORM, '{ ...rest, check_in: asks } : rest)', '{ ...rest, check_in: asks } : { ...rest, check_in: null })']]],
  ['c1 a new id for changed words', [[QUESTION, '...(was?.id && was.kind === kind && { id: was.id }), ', '']]],
  ['c2 the id kept with another kind', [[QUESTION, 'was?.id && was.kind === kind && {', 'was?.id && {']]],
  ['d1 the spaces at the ends sent', [[QUESTION, 'kind, text: words }', 'kind, text }']]],
  ['d2 more than 200 letters', [[QUESTION, 'text.length > QUESTION_MAX || ', '']]],
  ['d3 a line break in a question', [[QUESTION, "words.replace(BREAKS, ' ')", 'words']]],
  ['d4 half an emoji', [[QUESTION, ' || NOT_ONE_LINE.test(text)', '']]],
  ['d5 the same question twice', [[QUESTION, "? 'Each thing can be asked once.' : null", '? null : null']]],
  ['e the picks of the one before', [[FORM, '    setAsks(asksOf(content));\n', '']]],
  ['f a key of a newer app thrown away', [[ASKS, 'undefined : draft)', 'undefined : { ask, own, ...(when_done && { when_done }) })']]],
  ['q1 the second quick tap taken', [[QUESTION, 'if (Math.abs(Date.now() - at) >= SECOND_TAP_MS) go();', 'go();']]],
  ['q5 a clock set back holds every tap up', [[QUESTION, 'Math.abs(Date.now() - at)', '(Date.now() - at)']]],
  ['1e a line ends inside a pair', [[FORM, "{value.replace(/(\\ba|\\d) (?=line|own)/gi, '$1\\u00a0')}", '{value}']]],
  ['q2 the form closed by the second tap on the close sign', [[FORM, 'onClose={settled(onCancel)}', 'onClose={onCancel}']]],
  ['q3 the piece saved by the second tap on Done', [[FORM, 'onPress={settled(handleSubmit)}', 'onPress={handleSubmit}']]],
  ['q4 the first tap on the page over the last one', [[ASKS, 'useState(() => quickTaps(Date.now()))', 'useState(() => quickTaps())']]],
  ['L1 the value never goes under its words', [[FORM, '{ flexBasis: 120 * fontScale }', '{ flexBasis: 0, flexShrink: 1 }']], '320 wide'],
  ['L2 the card as wide inside on every phone', [[QUESTION, 'paddingHorizontal: side }', 'paddingHorizontal: 20 }']], '320 wide'],
  ['L3 a box that grows without an end', [[QUESTION, '{ maxHeight: height / (4.5 + fontScale) }, ', '']], 'with the keys up'],
  ['L4 the reason at the end of what scrolls', [[QUESTION, '      {error ? <Text', '      {false ? <Text'], [QUESTION, '        {children}\n        {scrolls', '        {children}\n        {error ? <Text style={[sheet.small, { color: colors.error }]}>{error}</Text> : null}\n        {scrolls']], '375 by 667, text at'],
  ['L5 the foot stands still with no room for it', [[QUESTION, 'const scrolls = keys && tight;', 'const scrolls = false;']], 'with the keys up'],
  ['L6 the page does not go to the box', [[QUESTION, 'room.current = tall; if (typing) boxInSight();', 'room.current = tall;']], 'with the keys up'],
  ['L7 the keys stay over the reason', [[QUESTION, 'if (error && tight) Keyboard.dismiss();', '']], 'with the keys up'],
];
jest.setTimeout(2_400_000);
const PART = Number(/PART=(\d)/.exec('PART=2')![1]);
it('each part undone once', () => {
  const said: string[] = [];
  const run = (only: string) => {
    const out = at(`.breaks-${process.pid}.json`);
    try { execFileSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, '-t', only, 'src/screens/coach/__tests__/checkInAsks.test.tsx'], { cwd: at('.'), stdio: 'ignore', env: { ...process.env, JEST_WORKER_ID: undefined as never } }); } catch { /* red is what is asked for */ }
    const got = JSON.parse(fs.readFileSync(out, 'utf8')) as { numPassedTests: number; numFailedTests: number; testResults: { message: string; assertionResults: { status: string; title: string; fullName: string }[] }[] };
    fs.unlinkSync(out);
    return got;
  };
  if (PART === 2) { const all = run(''); said.push(`BASE ${all.numFailedTests} red, ${all.numPassedTests} green`, ...all.testResults.map((r) => (r.message ? `BASE RED ${r.message.slice(0, 5000)}` : ''))); }
  for (const [name, edits, only = PAGES] of BREAKS.filter(([n]) => /^(L|q|1e|7)/.test(n))) {
    const kept = new Map(edits.map(([f]) => [f, fs.readFileSync(at(f), 'utf8')]));
    let missed = '';
    for (const [f, from, to] of edits) {
      const now = fs.readFileSync(at(f), 'utf8');
      if (now.split(from).length !== 2) { missed = `${f}: ${now.split(from).length - 1} places`; break; }
      fs.writeFileSync(at(f), now.replace(from, () => to));
    }
    if (!missed) {
      const got = run(only);
      const red = got.testResults.flatMap((r) => r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.title));
      said.push(`BREAK ${name}: ${red.length} red, ${got.numPassedTests} green`, ...red.slice(0, 4).map((r) => `    ${r}`), ...(red.length ? [] : [`    NOTHING RED ${got.testResults.map((r) => r.message.slice(0, 300)).join(' ')}`]));
    } else said.push(`BREAK ${name}: NOT APPLIED ${missed}`);
    for (const [f, was] of kept) fs.writeFileSync(at(f), was);
  }
  process.stdout.write(`\n${said.join('\n')}\n`);
});
