/** LO lens, throwaway: jest inside jest. Never merge. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const at = (f) => path.join(ROOT, f);
const read = (f) => fs.readFileSync(at(f), 'utf8');
const mainOf = (f) => fs.readFileSync(path.join(__dirname, 'main', `${f.replace(/\//g, '~')}.txt`), 'utf8');
const say = (line) => fs.writeSync(2, `LO| ${line}\n`);

const K = 'src/screens/client/kitchen/__tests__/LO_SMS1.b1.nameWraps.test.tsx';
const F = 'src/screenshots/__tests__/storeFrameRoutes.test.tsx';
const P = 'src/screens/client/settings/__tests__/SettingsScreen.parity.test.tsx';
const N = 'src/screens/client/settings/__tests__/SettingsScreen.noRedoSetup.profileCache.test.tsx';
const R = 'src/utils/log/__tests__/mealPhotoRepeat.lo992r1.test.ts';
const C = 'src/components/log/__tests__/ls992r1.mealChangeKeepsPhoto.btest.test.tsx';
const A = 'src/__tests__/packageContentAdd.test.tsx';
const D = 'src/screenshots/__tests__/captureDriver.test.ts';
const G = 'src/__tests__/installedFakes.guard.test.ts';
const CAL = 'src/calendar/__tests__/phoneCalendar.test.ts';
const VOICE = 'src/services/__tests__/voiceAudio.test.tsx';
const formerlyVirtual = [K, F, P, N];
const others = [
  'src/components/community/space-chat/__tests__/DMPARITYKitSend.test.tsx',
  'src/components/community/space-chat/__tests__/LSSCM4R1Screenshot.btest.test.tsx',
  'src/components/community/space-chat/__tests__/SCM4PhotoSend.test.tsx',
  'src/components/community/space-chat/__tests__/SCM4SignOut.test.tsx',
  'src/screens/community/__tests__/SCM4PhotoRows.test.tsx',
  'src/components/log/__tests__/FoodSearchView.mealPhoto.test.tsx',
  'src/components/log/__tests__/mealPhotoNeverSilent.fix992r2.test.tsx',
  'src/utils/log/__tests__/ls992r1.repeatKeepsPhoto.btest.test.ts',
  'src/utils/log/__tests__/mealPhotoAttach.test.ts',
  R, C,
  'src/__tests__/biometricLockService.test.ts',
  'src/hooks/__tests__/useBiometricGate.test.ts',
  'src/screens/client/__tests__/edgePagesInUse.test.tsx',
  'src/screens/coach/__tests__/coachSettingsTruthfulness.test.tsx',
  'src/lib/ai/__tests__/consentK1150.test.tsx',
];

let turn = 0;
/** Runs the suites in one process, in this order; gives back the red ones, each with its red cases. */
function jest1(files, { env = {}, args = ['-i'] } = {}) {
  const out = path.join(os.tmpdir(), `lo-out-${turn += 1}.json`);
  const began = Date.now();
  const run = spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', '--ci', ...args, '--forceExit', '--json', '--outputFile', out,
    '--testSequencer', path.join(__dirname, 'seq.js'), '--runTestsByPath', ...files], {
    cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, JEST_WORKER_ID: undefined, LO_ORDER: files.join('|'), ...env } });
  if (!fs.existsSync(out)) throw new Error(`no result: ${run.stderr.slice(-3000)}`);
  const res = JSON.parse(fs.readFileSync(out, 'utf8'));
  const red = {};
  for (const suite of res.testResults) {
    const name = path.relative(ROOT, suite.name);
    if (suite.status === 'passed') continue;
    const cases = suite.assertionResults.filter((c) => c.status === 'failed');
    red[name] = { cases: cases.map((c) => c.fullName), why: (cases[0]?.failureMessages?.[0] ?? suite.message ?? '').replace(/\x1b\[[0-9;]*m/g, '').split('\n').filter((l) => l.trim()).slice(0, 4).join(' / ').slice(0, 260) };
  }
  if (res.testResults.length !== files.length) throw new Error(`${res.testResults.length} of ${files.length} suites ran`);
  say(`   ran ${res.testResults.length} suites, ${res.numPassedTests} green cases, ${res.numFailedTests} red cases, ${Math.round((Date.now() - began) / 1000)} s`);
  return red;
}
/** Writes texts over files, runs, puts the old ones back. */
function withFiles(texts, body) {
  const old = Object.keys(texts).map((f) => [f, fs.existsSync(at(f)) ? read(f) : null]);
  for (const [f, text] of Object.entries(texts)) fs.writeFileSync(at(f), text);
  try { return body(); } finally { for (const [f, text] of old) text === null ? fs.rmSync(at(f)) : fs.writeFileSync(at(f), text); }
}
const swap = (f, from, to, text = read(f)) => {
  if (text.split(from).length !== 2) throw new Error(`${f}: "${from}" stands ${text.split(from).length - 1} times`);
  return text.replace(from, () => to);
};
const show = (what, red) => {
  say(`${what}: ${Object.keys(red).length ? 'RED' : 'green'}`);
  for (const [f, r] of Object.entries(red)) say(`   red ${f}: ${r.cases.length} cases (${r.cases.slice(0, 3).join(' ; ').slice(0, 260)}) ${r.why}`);
};
const asOnMain = Object.fromEntries([...formerlyVirtual, 'jest.setup.js'].map((f) => [f, mainOf(f)]));

const MIN = 60_000;
describe('1. all suites that fake one of the installed modules, in one worker', () => {
  const first = [...formerlyVirtual, ...others, CAL, VOICE];
  const last = [...others, CAL, VOICE, ...[...formerlyVirtual].reverse()];
  it('head, the four first', () => { const red = jest1(first); show('head, the four first', red); expect(Object.keys(red)).toEqual([]); }, 12 * MIN);
  it('head, the four last', () => { const red = jest1(last); show('head, the four last', red); expect(Object.keys(red)).toEqual([]); }, 12 * MIN);
  it('main, the four first', () => { const red = withFiles(asOnMain, () => jest1(first)); show('main, the four first', red); expect(Object.keys(red)).toEqual(expect.arrayContaining([R, C])); }, 12 * MIN);
  it('main, the four last', () => { const red = withFiles(asOnMain, () => jest1(last)); show('main, the four last', red); expect(Object.keys(red)).toEqual(expect.arrayContaining([P])); }, 12 * MIN);
});

describe('2. day plans: the whole suite, looked at late, on a busy worker, told late', () => {
  const HERE = "const CONTENTS = '/v1/coach/packages/pkg1/contents';";
  // After every press the page is looked at 40 ms later.
  const late = `const loTimeout = setTimeout; const loPress = fireEvent.press;
(fireEvent as any).press = async (...a: any[]) => { await (loPress as any)(...a); await act(async () => { await new Promise((r) => loTimeout(r, 40)); }); };\n${HERE}`;
  // Each read of the server holds the only thread for 25 ms.
  const BUSY = '  mockGet.mockImplementation(async (url: string, config?: { params?: { cursor?: string } }) => {';
  const busy = `${BUSY}\n    { const t = process.hrtime.bigint(); while (process.hrtime.bigint() - t < BigInt(25e6)) { /* busy */ } }`;
  // The page is told of each answer 40 ms later.
  const told = `const loTimeout = setTimeout; (require('@tanstack/react-query') as any).notifyManager.setScheduler((cb: () => void) => { loTimeout(cb, 40); });\n${HERE}`;
  const SHARES = 'the list of day plans shares the list the meal pages keep';
  it.each([['looked at late', HERE, late], ['busy worker', BUSY, busy], ['told late', HERE, told]])('%s', (what, from, to) => {
    const main = withFiles({ [A]: swap(A, from, to, mainOf(A)) }, () => jest1([A]));
    show(`day plans, ${what}, suite as on main`, main);
    const head = withFiles({ [A]: swap(A, from, to) }, () => jest1([A]));
    show(`day plans, ${what}, suite at the head`, head);
    if (what === 'looked at late') expect(main[A]?.cases ?? []).toContain(SHARES);
    expect(head[A]?.cases ?? []).not.toContain(SHARES);
  }, 5 * MIN);
});

describe('3. store driver: the folder for temporary files has a size in its name', () => {
  it('red as on main, green at the head', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lo-7x9-'));
    const main = withFiles({ [D]: mainOf(D) }, () => jest1([D], { env: { TMPDIR: tmp } }));
    show('store driver, suite as on main', main);
    const head = jest1([D], { env: { TMPDIR: tmp } });
    show('store driver, suite at the head', head);
    expect(Object.keys(main)).toEqual([D]);
    expect(Object.keys(head)).toEqual([]);
  }, 6 * MIN);
});

describe('4. breaks of the app, one at a time', () => {
  const PHOTO = 'src/utils/log/mealPhoto.ts';
  const PICK = 'src/screens/coach/programs/ProgramAssetPicker.tsx';
  const DRIVER = 'scripts/capture-screenshots-web.js';
  const breaks = [
    ['the photo goes to the server twice', PHOTO, '      await send(link);\n    } catch', '      await send(link); await send(link);\n    } catch', [R], [C]],
    ['a kept photo is let go once it is uploaded', PHOTO, 'if ((await photo.link) || kept !== photo) return;', 'if (kept !== photo) return; await photo.link;', [R, C], []],
    ['the photo goes with its sides changed over', PHOTO, 'width: photo.width, height: photo.height', 'width: photo.height, height: photo.width', [R, C], []],
    ['turning the fingerprint off is not kept', 'src/components/BiometricUnlockSetting.tsx', 'await setBiometricOptIn(next);', 'if (next) await setBiometricOptIn(next);', [P], [N]],
    ['a row of Settings has another name', 'src/screens/client/SettingsScreen.tsx', 'label="Haptics enabled"', 'label="Vibration"', [P, N], []],
    ['the kept day plans are never read again', PICK, 'refetchOnMount: "always"', 'refetchOnMount: false', [A], []],
    ['the kept day plans are hidden while they are read', PICK, '  if (rows.length === 0) {', '  if (options.isFetching) return <LoadingRow label="Loading your library" />;\n  if (rows.length === 0) {', [A], []],
    ['the folder of a size has its sides changed over', DRIVER, 'const dir = path.join(out, `${size.width}x${size.height}`);', 'const dir = path.join(out, `${size.height}x${size.width}`);', [D], []],
    ['all sizes go into one folder', DRIVER, 'const dir = path.join(out, `${size.width}x${size.height}`);', 'const dir = out;', [D], []],
    ['a long meal name stays on one line', 'src/screens/client/kitchen/SaveMealSheet.tsx', 'multiline submitBehavior="blurAndSubmit"', 'submitBehavior="blurAndSubmit"', [K], []],
    ['the demo server has no food log', 'src/screenshots/mockAdapter.ts', 'pattern: /^\\/log\\/daily/,', 'pattern: /^\\/log\\/nothing/,', [F], []],
    ['a saved calendar entry is called opened', 'src/calendar/phoneCalendar.ts', "if (result.action === 'saved') return { kind: 'added' };", '', [CAL], []],
    ['the sound session is never let go', 'src/services/voiceAudio.ts', 'audio.setIsAudioActiveAsync(false)', 'audio.setIsAudioActiveAsync(true)', [VOICE], []],
  ];
  it.each(breaks)('%s', (what, f, from, to, red, free) => {
    const got = withFiles({ [f]: swap(f, from, to) }, () => jest1([...red, ...free]));
    show(`break: ${what}`, got);
    expect(Object.keys(got)).toEqual(expect.arrayContaining(red));
  }, 4 * MIN);

  it('the guard: a virtual fake in a suite, in the set-up, in the check folder; and spellings it does not read', () => {
    const put = (f, line) => { const red = withFiles({ [f]: `${fs.existsSync(at(f)) ? read(f) : ''}\n${line}\n` }, () => jest1([G])); show(`guard: ${f}: ${line.replace(/\n/g, ' ')}`, red); return Object.keys(red).length; };
    expect(put(R, "jest.mock('expo-image-picker', () => ({}), {\n  virtual:\n    true,\n});")).toBe(1);
    expect(put('jest.setup.js', "jest.mock('expo-audio', () => ({}), {virtual:true});")).toBe(1);
    expect(put('.github/all-switches-on/zzlo.check.js', "jest.mock('expo-audio', () => ({}), { 'virtual': true });")).toBe(1);
    put('src/screens/coach/import-journey/__tests__/sideEffectGuards.cjs', "jest.mock('expo-clipboard', () => ({}), { virtual: true });");
    put(R, "const virtual = true; jest.mock('expo-image-picker', () => ({}), { virtual });");
  }, 6 * MIN);
});

describe('5. a machine with too much to do', () => {
  it('the cured suites, four rounds in four workers beside twelve busy programs', () => {
    const load = Array.from({ length: 12 }, () => spawn(process.execPath, ['-e', 'for (;;);'], { stdio: 'ignore' }));
    try {
      for (let i = 1; i <= 4; i += 1) {
        const red = jest1([K, R, P, C, A, N, G, ...(i === 1 ? [D] : [])], { args: ['-w', '4'] });
        show(`busy machine, round ${i}`, red);
        expect(Object.keys(red)).toEqual([]);
      }
    } finally { load.forEach((p) => p.kill('SIGKILL')); }
  }, 10 * MIN);
});
