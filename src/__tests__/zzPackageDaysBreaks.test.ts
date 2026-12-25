// Sent through the lane only, never committed: undoes each part of the change once and runs the tests that hold it.
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
const at = (f: string) => path.resolve(__dirname, '../..', f);
const [RULES, PAGE] = ['src/__tests__/packageDays.words.test.ts', 'src/screens/coach/__tests__/packageDays.test.tsx'];
const DIR = 'src/screens/coach/payments/';
const [FORM, WORDS, PLAN, LIST, SEND, PICKER] = [`${DIR}contents/ContentAttachForm.tsx`, `${DIR}contents/messageWords.ts`, `${DIR}contents/planWords.ts`, `${DIR}CoachPackageContentsScreen.tsx`, `${DIR}contents/PushConfirmModal.tsx`, 'src/screens/coach/programs/ProgramAssetPicker.tsx'];
type Break = [name: string, edits: [file: string, from: string, to: string][]];
const BREAKS: Break[] = [
  ['1a the list in the order it was added', [[LIST, '          data={shown}\n', '          data={contents}\n']]],
  ['1b the shown order used for the piece before', [[LIST, 'editing ? contents.findIndex((c) => c.id === editing.id) : contents.length;', 'editing ? shown.findIndex((c) => c.id === editing.id) : shown.length;'], [LIST, 'goesOut(contents, at - 1) ? contents[at - 1] : null', 'goesOut(shown, at - 1) ? shown[at - 1] : null']]],
  ['1c inside a day a text before what is no text', [[PLAN, 'isText(first) ? 1 + minutesOf(at) : 0', 'isText(first) ? 1 + minutesOf(at) : 9999']]],
  ['1d On completion on its own place', [[PLAN, "piece.cadence_kind === 'on_completion' && groups.length", 'false']]],
  ['2a the hour left out of the second line', [[PLAN, "return isText(piece) ? `${day} at ${hourOf(piece.cadence_payload.at)}` : day;", 'return day;']]],
  ['2b midnight written 0 AM', [[PLAN, 'hour % 12 || 12', 'hour % 12']]],
  ['3a a text named by its title', [[LIST, "(isText(content) ? firstWords(content.display_caption ?? '') : content.display_title?.trim())", 'content.display_title?.trim()']]],
  ['3b the brackets spoken', [[LIST, 'isText(item) ? spoken(rowTitle) : rowTitle', 'rowTitle']]],
  ['3c a comma left before the dots', [[WORDS, "words.replace(/[\\s.,]+$/, '')", 'words']]],
  ['5 the old question for a text', [[LIST, 'const text = isText(content);', 'const text = false;']]],
  ['6a Video offered again', [[FORM, "kind !== 'video' && (featureFlags", '(featureFlags']]],
  ['6b a saved check-in shown as a message', [[FORM, "(!o.id || (o.id === CHECK_IN) === (id === CHECK_IN))", '(!o.id || o.id !== CHECK_IN)']]],
  ['7 a title sent with a text', [[FORM, 'display_title: words ? null : title.text.trim() || null', 'display_title: title.text.trim() || null'], [FORM, '{isMessage ? null : (\n            <View style={sheet.group}>\n              <Text style={sheet.label}>Title (optional)</Text>', '{(\n            <View style={sheet.group}>\n              <Text style={sheet.label}>Title (optional)</Text>']]],
  ['8a the name at the end, not at the cursor', [[FORM, 'cursor.current ?? { start: message.length', 'null ?? { start: message.length']]],
  ['8b no space before the name', [[WORDS, "/[^\\s([{\"'\\u201c\\u2018]$/.test(before) ? ' ' : ''", "''"]]],
  ['8c a word in brackets broken by a tap in it', [[WORDS, 'if (at < from && from < behind) from = start === end ? behind : at;', '']]],
  ['8d past 2,000', [[WORDS, 'next.length > MESSAGE_MAX ? null :', '']]],
  ['9 the name in the preview not forest', [[FORM, 'style={{ color: sc.accentText }}>{piece}', '>{piece}']]],
  ['10a the first client, name or not', [[FORM, ').find(Boolean) : null', ')[0] : null']]],
  ['10b no name: the name as it is saved', [[WORDS, '[withoutName(kept)]', '[kept]']]],
  ['11 a ready text without its day', [[FORM, "plan({ kind: 'relative_to_purchase', day });", "plan({ kind: 'relative_to_purchase' });"]]],
  ['12 the check-in line for a message too', [[FORM, '{kind?.id === CHECK_IN ? (', '{isMessage ? (']]],
  ['13a the unknown word let through', [[FORM, '        ? words.wrong\n', '        ? null\n']]],
  ['13b the name saved as it is shown', [[FORM, 'words ? words.kept : caption', 'words ? message.trim() : caption']]],
  ['14a a new text right away', [[FORM, "kind: textId ? 'relative_to_purchase' : 'immediate',", "kind: 'immediate',"]]],
  ['14b the first day over the one the coach has set', [[FORM, 'if (to.id ? !when.own : isMessage)', 'if (to.id || isMessage)']]],
  ['14c the time of a text left on another kind', [[FORM, 'if (to.id ? !when.own : isMessage)', 'if (to.id && !when.own)']]],
  ['15a N saved, not N - 1', [[FORM, 'offset_days: day - 1', 'offset_days: day']]],
  ['15b N - 1 shown, not N', [[FORM, 'String(offset + 1)', 'String(offset)']]],
  ['15c Day 367 let through', [[FORM, 'day <= 366', 'day <= 999']]],
  ['16a the hour left out', [[FORM, 'const hour = isMessage ? { at: when.at } : null;', 'const hour = null;']]],
  ['16b the hour read in another zone', [[FORM, 'time.getHours()', 'time.getUTCHours()']]],
  ['16c an hour with other pieces too', [[FORM, 'const hour = isMessage ? { at: when.at } : null;', 'const hour = { at: when.at };']]],
  ['17a the night line at 8 AM', [[PLAN, 'minutes < 8 * 60', 'minutes <= 8 * 60']]],
  ['17b no night line at 9 PM', [[PLAN, 'minutes >= 21 * 60', 'minutes > 21 * 60']]],
  ['18a the sentence from the field', [[FORM, '                    <Text style={sheet.strong}>{says}</Text>', "                    <Text style={sheet.strong}>{when.kind === 'relative_to_purchase' && isMessage ? `On Day ${when.day} at ${hourOf(when.at)}, each client's time.` : says}</Text>"]]],
  ['18b the page to its end under the calendar of a text', [[FORM, '(isMessage ? bringInSight(calendar) : scroll', '(scroll']]],
  ['19 the line in edit left out', [[FORM, '{isEdit && isMessage ? (', '{false ? (']]],
  ['20a the switch shown for a text', [[LIST, 'textLine={pushTarget && isText(pushTarget) ? (day) => handLine(pushTarget, day) : undefined}', 'textLine={undefined}']]],
  ['20b midnight of the picked day, not nine', [[LIST, '(isText(target) ? nineOn(fireAt) : fireAt)', 'fireAt']]],
  ['20c a text whose hour has gone by still says its hour', [[PLAN, "gone && day.toDateString() === now.toDateString() ? 'Goes out now.' :", '']]],
  ['b an unknown key thrown away', [[FORM, 'const saved = content?.cadence_kind === when.kind ? (content.cadence_payload ?? {}) : null;', 'const saved = null as Record<string, unknown> | null;']]],
  ['keyboard: a list that grows late pushes the box away', [[FORM, 'if (more && Keyboard.isVisible())', 'if (false)']]],
  ['error: the page stays where it is', [[FORM, 'onLayout={() => scroll.current?.scrollToEnd({ animated: true })} testID="content-attach-error"', 'testID="content-attach-error"']]],
  ['words: the old sentence of the saved workouts', [[PICKER, 'No saved workouts with exercises yet.', 'No saved workouts yet.']]],
  ['words: programs for workouts', [[PICKER, 'load: "load your workouts"', 'load: "load your programs"']]],
];
jest.setTimeout(1_400_000);
const PART = Number(/PART=(\d)/.exec('PART=1')![1]);
it('each part undone once', () => {
  const said: string[] = [];
  const run = () => {
    const out = at(`.breaks-${process.pid}.json`);
    try { execFileSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, RULES, PAGE], { cwd: at('.'), stdio: 'ignore', env: { ...process.env, JEST_WORKER_ID: undefined as never } }); } catch { /* red is what is asked for */ }
    const got = JSON.parse(fs.readFileSync(out, 'utf8')) as { numPassedTests: number; numFailedTests: number; testResults: { message: string; assertionResults: { status: string; title: string; fullName: string }[] }[] };
    fs.unlinkSync(out);
    return got;
  };
  if (PART === 0) {
    const all = run();
    said.push(`BASE ${all.numFailedTests} red, ${all.numPassedTests} green`, ...all.testResults.flatMap((r) => r.assertionResults.map((a) => `CASE ${a.status} ${a.fullName.replace(/\n/g, ' ')}`)), ...all.testResults.map((r) => (r.message ? `BASE RED ${r.message.slice(0, 6000)}` : '')));
  }
  for (const [name, edits] of BREAKS.filter((_, i) => i % 2 === PART)) {
    const kept = new Map(edits.map(([f]) => [f, fs.readFileSync(at(f), 'utf8')]));
    let missed = '';
    for (const [f, from, to] of edits) {
      const now = fs.readFileSync(at(f), 'utf8');
      if (now.split(from).length !== 2) { missed = `${f}: ${now.split(from).length - 1} places`; break; }
      fs.writeFileSync(at(f), now.replace(from, () => to));
    }
    let red: string[] = [];
    if (!missed) {
      const got = run();
      red = got.testResults.flatMap((r) => r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.title));
      said.push(`BREAK ${name}: ${red.length} red, ${got.numPassedTests} green`, ...red.slice(0, 5).map((r) => `    ${r}`), ...(red.length ? [] : [`    NOTHING RED ${got.testResults.map((r) => r.message.slice(0, 300)).join(' ')}`]));
    } else said.push(`BREAK ${name}: NOT APPLIED ${missed}`);
    for (const [f, was] of kept) fs.writeFileSync(at(f), was);
  }
  process.stdout.write(`\n${said.join('\n')}\n`);
});
