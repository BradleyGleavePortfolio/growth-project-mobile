/** Scratch, never committed: undoes one part at a time and names the cases that go red. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync, writeSync } from 'fs';
const P = 'src/screens/coach/payments/', C = 'src/screens/coach/__tests__/', U = 'src/__tests__/';
const page = `${P}CoachPackageContentsScreen.tsx`, last = `${P}contents/PushConfirmModal.tsx`, form = `${P}contents/ContentAttachForm.tsx`, day = `${P}contents/useToday.ts`, edit = `${P}CoachPackageEditScreen.tsx`, people = `${P}CoachPackageSubscribersScreen.tsx`, lists = 'src/screens/coach/programs/ProgramAssetPicker.tsx', shown = 'src/screens/client/packageDetail/PackageDetailSurface.tsx';
const parts = `${C}coachPackagePartsStyleC.test.tsx`, phone = `${C}coachPackagesOnPhone.test.tsx`, add = `${U}packageContentAdd.test.tsx`, screen = `${U}CoachPackageContentsScreen.test.tsx`, lock = `${U}CoachPackageEditScreen.lockPreview.test.tsx`;
const note = /        \{pricingLocked \? \([\s\S]*?\) : null\}\n/;
type M = [name: string, file: string, from: string | RegExp, to: string | ((s: string) => string), tests: string, only?: string];
const one = `${U}PushConfirmModal.test.tsx`, ask = `${P}contents/PushPromptSheet.tsx`;
const G = '    if (!takesTaps.current) return;\n', FIRST = 'the last sheet takes no tap';
const ALL: M[] = [
  ['second: the button takes every tap', last, G, '', `${parts} ${one}`],
  ['second: 600 ms', last, 'NO_TAP_MS = 1000', 'NO_TAP_MS = 600', parts, FIRST],
  ['second: 1,200 ms', last, 'NO_TAP_MS = 1000', 'NO_TAP_MS = 1200', parts, FIRST],
  ['second: counted at the first opening only', last, '    takesTaps.current = false;\n    if (!visible)', '    if (!visible)', parts, FIRST],
  ['second: the count of a closed sheet goes on', last, '    return () => clearTimeout(second);\n', '', one],
  ['second: counted again after a failed send in the open sheet', last, '  }, [visible]);\n\n  const handlePickerChange', '  }, [visible, submitting]);\n\n  const handlePickerChange', parts, FIRST],
  ['second: an early tap is kept', last, G, '    if (!takesTaps.current) { setTimeout(onConfirm, NO_TAP_MS); return; }\n', parts, FIRST],
  ['second: an early tap buzzes', last, G, '    if (!takesTaps.current) { warningTap(); return; }\n', one],
  ['second: by the clock of the phone', last, 'const second = setTimeout(() => { takesTaps.current = true; }, NO_TAP_MS);', 'const till = Date.now() + NO_TAP_MS; const second = setInterval(() => { if (Date.now() >= till) takesTaps.current = true; }, 50);', one],
  ['look: dim in the first second', last, '!canConfirm && styles.dim', '(!canConfirm || !takesTaps.current) && styles.dim', parts, FIRST],
  ['look: the button says it is off in the first second', last, 'accessibilityState={{ disabled: !canConfirm }}', 'accessibilityState={{ disabled: !canConfirm || !takesTaps.current }}', parts, FIRST],
  ['last sheet: no day until one is picked', last, 'if (visible && !hasFireAt) onChangeFireAt(minimumDate);', '', parts, FIRST],
  ['guard: a second send at the same press', page, '    if (submitInFlightRef.current) return;\n', '', parts, `${FIRST}|two fast taps`],
  ['guard: a day that has passed at the press', last, '!hasAudience || !fireAtValidNow || submitting', '!hasAudience || submitting', one],
  ['words: the row says Push', page, '`Send ${rowTitle} to existing clients`', '`Push ${rowTitle} to existing clients`', parts, 'every state|screen reader'],
  ['words: the date of this push', last, /Choose the date this goes out/g, 'Choose the date this push goes out', parts, 'every state|screen reader'],
  ['words: Pushes this update', ask, 'Opens the last step, where you choose the day and send this to clients', 'Pushes this update to clients', parts, 'every state|screen reader'],
  ['words: with no push', ask, 'Sends nothing now. Only future clients get this update', 'Applies this update to future clients only, with no push', parts, 'every state|screen reader'],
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
  const base = jest_([parts, one, screen].join(' '));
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
