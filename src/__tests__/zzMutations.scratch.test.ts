/** Scratch, never committed: undoes one part at a time and names the cases that go red. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync, writeSync } from 'fs';
const P = 'src/screens/coach/payments/', C = 'src/screens/coach/__tests__/', U = 'src/__tests__/';
const page = `${P}CoachPackageContentsScreen.tsx`, last = `${P}contents/PushConfirmModal.tsx`, form = `${P}contents/ContentAttachForm.tsx`, day = `${P}contents/useToday.ts`, edit = `${P}CoachPackageEditScreen.tsx`, people = `${P}CoachPackageSubscribersScreen.tsx`, lists = 'src/screens/coach/programs/ProgramAssetPicker.tsx', shown = 'src/screens/client/packageDetail/PackageDetailSurface.tsx';
const parts = `${C}coachPackagePartsStyleC.test.tsx`, phone = `${C}coachPackagesOnPhone.test.tsx`, add = `${U}packageContentAdd.test.tsx`, screen = `${U}CoachPackageContentsScreen.test.tsx`, lock = `${U}CoachPackageEditScreen.lockPreview.test.tsx`;
const note = /        \{pricingLocked \? \([\s\S]*?\) : null\}\n/;
type M = [name: string, file: string, from: string | RegExp, to: string | ((s: string) => string), tests: string, only?: string];
const ALL: M[] = [
  ['last sheet: no day until one is picked', last, 'if (visible && !hasFireAt) onChangeFireAt(minimumDate);', '', parts, 'what the calendar marks|one client'],
  ['last sheet: the day does not turn by itself', day, 'setTimeout(draw, ', 'setTimeout(() => undefined, ', parts, 'midnight'],
  ['last sheet: coming back to the app draws nothing', day, "addEventListener('change', draw)", "addEventListener('change', () => undefined)", parts, 'midnight'],
  ['sending: today goes out from its start', page, 'new Date(Math.max(fireAt.getTime(), Date.now())).toISOString()', 'fireAt.toISOString()', parts, 'what the calendar marks'],
  ['sending: a later day goes out now too', page, 'Math.max(fireAt.getTime(), Date.now())', 'Date.now()', parts, 'what the calendar marks'],
  ['form: the tap takes no day', form, 'if (!unnamed) return;', 'return;', `${parts} ${add}`, 'Pick a day|midnight|when it goes out'],
  ['form: the day is not read aloud', form, 'AccessibilityInfo.announceForAccessibility(dayName(day));', '', parts, 'Pick a day'],
  ['form: the day does not turn under the calendar', form, 'const unnamed = inline && open && !marked;', 'const unnamed = inline && open && !value;', `${parts} ${add}`, 'midnight|has passed'],
  ['form: Android takes a day before it asks', form, 'const unnamed = inline && open && !marked;', 'const unnamed = open && !marked;', add, 'Android'],
  ['words: Confirm push', last, 'title="Send to clients"', 'title="Confirm push"', parts, 'the form'],
  ['words: Could not push', page, "'Could not send'", "'Could not push'", screen, 'push FAILURE'],
  ['words: the long dash of the empty page', page, 'No content yet. Add the first piece.</Text>', 'No content yet \u2014 add the first piece</Text>', `${parts} ${screen}`, 'every state|empty'],
  ['words: the long dash of nobody', last, 'No clients match yet. There is', 'No clients match yet \u2014 there is', parts, 'every state|one client'],
  ['words: a pull that is not there', page, 'Could not load content. Try again.', 'Could not load content. Pull to try again.', parts, 'did not load|did not'],
  ['one client: the sentence', page, 'audienceLabel={activeClients(audienceCount)}', 'audienceLabel="active clients"', parts, 'one client is'],
  ['one client: the message after it', page, '${activeClients(res.data.scheduled)}.', 'active clients.', parts, 'one client is'],
  ['one word: Preview as buyer', edit, 'label="Preview as client"', 'label="Preview as buyer"', lock, 'preview as client'],
  ['one word: Buyer preview, the bar', edit, '>Client preview</Text>', '>Buyer preview</Text>', lock, 'preview as client'],
  ['one word: Buyer preview, the banner', shown, '            Client preview \u2014', '            Buyer preview \u2014', lock, 'preview as client'],
  ['row: the dot is not cut off', page, "rowMetaEdge: { overflow: 'hidden' }", 'rowMetaEdge: {}', parts, 'the dot stands'],
  ['row: the dot stays inside the edge', page, '{ marginLeft: -dot }', '{ marginLeft: 0 }', parts, 'the dot stands'],
  ['row: a long day does not turn inside its room', page, 'rowWhen: { flexShrink: 1 }', 'rowWhen: {}', parts, '200 percent|signs'],
  ['upload: PDF, Video, PDF is the same list', form, '    setOpening((n) => n + 1);\n    setAssetType(kind);', '    setAssetType(kind);', add, 'changing the kind'],
  ['list: a saved workout without an exercise', lists, '    .filter((w) => w.exercise_count > 0)\n', '', add, 'exercise'],
  ['list: one exercise is not enough', lists, 'w.exercise_count > 0', 'w.exercise_count > 1', add, 'exercise'],
  ['edit: the note stands under Billing', edit, note, (s) => { const n = s.match(note)![0]; return s.replace(n, '').replace('        {billingInterval !== "one_time" ? (', `${n}        {billingInterval !== "one_time" ? (`); }, phone, 'a sold package'],
  ['edit: the note stands over the price', edit, note, (s) => { const n = s.match(note)![0]; const at = s.indexOf('          Price ({'); const to = s.lastIndexOf('        <Label', at); const t = s.slice(0, to) + n + s.slice(to); return t.replace(n, ''); }, phone, 'a sold package'],
  ['clients: a line breaks inside a date', people, ".replace(/ /g, '\\u00a0')", '', phone, 'the clients of a package'],
];
const jest_ = (tests: string, only?: string) => {
  const env = { ...process.env }; delete env.JEST_WORKER_ID; delete env.NODE_ENV;
  const r = spawnSync('npx', ['jest', '--ci', '--json', '--silent', '--maxWorkers=3', ...tests.split(' '), ...(only ? ['-t', only] : [])], { encoding: 'utf8', env, maxBuffer: 1 << 28 });
  const j = JSON.parse(r.stdout.slice(r.stdout.indexOf('{"')));
  return { red: j.testResults.flatMap((f: { assertionResults: { status: string; title: string }[]; message: string; status: string }) => f.assertionResults.filter((a) => a.status === 'failed').map((a) => a.title).concat(f.status === 'failed' && !f.assertionResults.length ? ['THE FILE DOES NOT RUN'] : [])) as string[], green: j.numPassedTests as number };
};
it('every part undone turns a named case red', () => {
  const say = (s: string) => writeSync(2, `MUT ${s}\n`);
  const t0 = Date.now();
  const base = jest_([parts, phone, add, screen, lock].join(' '));
  say(`BASE red ${base.red.length} green ${base.green} ${base.red.join(' | ')}`);
  for (const [name, file, from, to, tests, only] of ALL) {
    if (Date.now() - t0 > 19 * 60e3) { say(`NOT RUN ${name}`); continue; }
    const was = readFileSync(file, 'utf8');
    const now = typeof to === 'function' ? to(was) : was.replace(from, () => to as string);
    if (now === was) { say(`NO CHANGE ${name}`); continue; }
    writeFileSync(file, now);
    try { const r = jest_(tests, only); say(`${r.red.length ? 'CAUGHT' : 'LIVED'} | ${name} | ${r.red.length} | ${r.red.slice(0, 3).join(' ; ').slice(0, 260)}`); } catch (e) { say(`ERROR ${name} ${String(e).slice(0, 200)}`); } finally { writeFileSync(file, was); }
  }
  say(`DONE in ${Math.round((Date.now() - t0) / 1000)} s`);
}, 22 * 60e3);
