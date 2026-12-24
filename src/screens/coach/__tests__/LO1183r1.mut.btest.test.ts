/** LO lens, round 1 on #1183: one line undone at a time, and which named files notice. Only for a throwaway lane. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';

jest.setTimeout(22 * 60000);
const P = 'src/screens/coach/payments/';
const T = 'src/screens/coach/__tests__/';
const U = 'src/__tests__/';
const parts = `${T}coachPackagePartsStyleC.test.tsx`;
const adds = [`${U}packageContentAdd.test.tsx`, `${U}packageContentAdd.brokenChain.test.tsx`, `${U}packageContentAdd.emptyDayPlan.test.tsx`, `${U}packageContentAdd.lateUpload.test.tsx`];
const list = [`${T}packagesListNotLoaded.test.tsx`, `${T}coachPackagesStyleC.test.tsx`];
const page = `${P}CoachPackageContentsScreen.tsx`;
const run = (files: string[], only?: string) => {
  const env = { ...process.env, FORCE_COLOR: '0' } as Record<string, string | undefined>;
  delete env.JEST_WORKER_ID;
  const r = spawnSync('npx', ['jest', '--ci', '--silent', ...files, ...(only ? ['-t', only] : [])], { env: env as NodeJS.ProcessEnv, encoding: 'utf8', maxBuffer: 1 << 27 });
  const out = `${r.stdout}${r.stderr}`;
  return { red: [...new Set(out.split('\n').filter((l) => /^\s+● .* › /.test(l)).map((l) => l.trim().slice(2)))], tail: (out.match(/^Tests:.*$/m) ?? ['NO RESULT ' + out.slice(-400)])[0] };
};
const MUTANTS: [string, string, string, string, string[]][] = [
  ['list: an older answer may replace a newer', `${P}CoachPackagesListScreen.tsx`, 'if (read < newestAnswer.current) return;', '', list],
  ['list: none said under an error', `${P}CoachPackagesListScreen.tsx`, 'ListEmptyComponent={error ? null : renderEmpty()}', 'ListEmptyComponent={renderEmpty()}', list],
  ['list: draft pill filled again', `${P}CoachPackagesListScreen.tsx`, "pkg.status === 'draft' ? styles.pillDraft : styles.pillActive", 'styles.pillActive', [parts]],
  ['page: the picked day not named', page, "cadence_kind === 'fixed_calendar' ? cadence_payload?.release_at : null", 'null', [parts]],
  ['page: 1 active clients', page, "count === 1 ? 'active client' : 'active clients'", "'active clients'", [parts]],
  ['page: today sent as its start', page, 'new Date(Math.max(fireAt.getTime(), Date.now()))', 'fireAt', [parts]],
  ['page: piece before counts though it never goes out', page, '&& goesOut(contents, at - 1) ?', '?', adds],
  ['page: name part shrinks again', page, 'flexGrow: 1, flexShrink: 0, flexBasis: 160', 'flexGrow: 1, flexShrink: 1, flexBasis: 160', [parts]],
  ['page: bright strip over the veil', page, '<DimmedClock />', '', [parts]],
  ['page: two taps add two', page, 'if (attaching.current) return;', '', adds],
  ['sheet: the second not counted again', `${P}contents/PushConfirmModal.tsx`, 'takesTaps.current = false;\n    if (!visible) return undefined;', 'if (!visible) return undefined;', [parts]],
  ['sheet: opens without a day', `${P}contents/PushConfirmModal.tsx`, 'if (visible && !hasFireAt) onChangeFireAt(minimumDate);', '', [parts]],
  ['day: not read again when the phone comes back', `${P}contents/useToday.ts`, "AppState.addEventListener('change', draw)", "AppState.addEventListener('change', () => undefined)", [parts]],
  ['form: PDF, Video, PDF is the same list', `${P}contents/ContentAttachForm.tsx`, 'if (kind === assetType) return;\n    setOpening((n) => n + 1);', 'if (kind === assetType) return;', [parts, ...adds]],
  ['form: the box not brought up again on Android', `${P}contents/ContentAttachForm.tsx`, 'if (typing.current && Keyboard.isVisible()) showText();', '', [parts, ...adds]],
  ['top: under the clock on Android', `${P}contents/SheetTop.tsx`, "Platform.OS === 'ios' ? 0 : clock", '0', [parts]],
  ['lists: a workout without an exercise', 'src/screens/coach/programs/ProgramAssetPicker.tsx', '.filter((w) => w.exercise_count > 0)', '', [parts, ...adds]],
  ['editor: a long box behind the clock', 'src/ui/layout/keepInView.ts', 'room.current - above', 'room.current', [`${T}coachPackageLongDescription.test.tsx`, 'src/ui/layout/__tests__/fieldInView.test.tsx']],
  ['clients: a year stands alone', `${P}CoachPackageSubscribersScreen.tsx`, ".replace(/ /g, '\\u00a0')", '', [`${T}coachPackagesOnPhone.test.tsx`, `${T}coachPackagesStyleC.test.tsx`]],
];

test('the head, my attacks, each line undone, and the cure for a held finger', () => {
  const said: string[] = [];
  const head = run([`${T}LO1183r1.attack.btest.test.tsx`]);
  said.push(`HEAD attacks: ${head.tail}`, ...head.red.map((r) => `   red: ${r}`));
  for (const [name, file, from, to, specs] of MUTANTS) {
    const was = readFileSync(file, 'utf8');
    if (was.split(from).length !== 2) { said.push(`NOT APPLIED ${name}: ${was.split(from).length - 1} places`); continue; }
    try {
      writeFileSync(file, was.replace(from, () => to));
      const r = run(specs);
      said.push(`${/NO RESULT/.test(r.tail) ? 'NO RESULT' : r.red.length ? 'CAUGHT' : 'LIVED'} ${name}: ${r.tail}`, ...r.red.slice(0, 2).map((x) => `   red: ${x.slice(0, 170)}`));
    } finally { writeFileSync(file, was); }
  }
  // The cure: a press is judged by the moment the finger comes down.
  const file = `${P}contents/PushConfirmModal.tsx`;
  const was = readFileSync(file, 'utf8');
  try {
    writeFileSync(file, was
      .replace('const takesTaps = useRef(false);', 'const takesTaps = useRef(false);\n  const early = useRef(false);')
      .replace('if (!takesTaps.current) return;', 'if (!takesTaps.current || early.current) return;')
      .replace('onPress={handleConfirm}', 'onPressIn={() => { early.current = !takesTaps.current; }}\n            onPress={handleConfirm}\n            onPressOut={() => { early.current = false; }}'));
    const r = run([`${T}LO1183r1.attack.btest.test.tsx`, parts, `${U}PushConfirmModal.test.tsx`]);
    said.push(`CURE: ${r.tail}`, ...r.red.map((x) => `   red: ${x}`));
  } finally { writeFileSync(file, was); }
  // eslint-disable-next-line no-console
  console.log(said.map((l) => `LO> ${l}`).join('\n'));
});
