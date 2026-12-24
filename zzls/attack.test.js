const { spawnSync, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const say = (s) => fs.writeSync(1, `LSRES ${s}\n`);
const abs = (f) => path.join(ROOT, f);
const base = (f) => fs.readFileSync(path.join(__dirname, 'base', `${f.replace(/\//g, '+')}.txt`), 'utf8');
const K = 'src/screens/client/kitchen/__tests__/LO_SMS1.b1.nameWraps.test.tsx';
const R = 'src/screenshots/__tests__/storeFrameRoutes.test.tsx';
const P = 'src/screens/client/settings/__tests__/SettingsScreen.parity.test.tsx';
const N = 'src/screens/client/settings/__tests__/SettingsScreen.noRedoSetup.profileCache.test.tsx';
const D = 'src/__tests__/packageContentAdd.test.tsx';
const C = 'src/screenshots/__tests__/captureDriver.test.ts';
const M1 = 'src/utils/log/__tests__/mealPhotoRepeat.lo992r1.test.ts';
const M2 = 'src/components/log/__tests__/ls992r1.mealChangeKeepsPhoto.btest.test.tsx';
const G = 'src/__tests__/installedFakes.guard.test.ts';
const PHOTO = ['src/utils/log/__tests__/mealPhotoAttach.test.ts', 'src/components/log/__tests__/mealPhotoNeverSilent.fix992r2.test.tsx',
  'src/utils/log/__tests__/ls992r1.repeatKeepsPhoto.btest.test.ts', 'src/components/log/__tests__/FoodSearchView.mealPhoto.test.tsx', M1, M2];
const FACE = ['src/screens/client/__tests__/edgePagesInUse.test.tsx', 'src/hooks/__tests__/useBiometricGate.test.ts'];
const K1150 = 'src/lib/ai/__tests__/consentK1150.test.tsx';
const SETUP = ['src/services/__tests__/voiceAudioMissingModule.test.tsx', 'src/services/__tests__/voiceAudio.test.tsx',
  'src/calendar/__tests__/phoneCalendar.test.ts', 'src/components/community/__tests__/VoiceNotePlayer.oneAtATime.test.tsx'];
const BIO = 'src/components/BiometricUnlockSetting.tsx';
const PICK = 'src/screens/coach/programs/ProgramAssetPicker.tsx';
const PHOTOSRC = 'src/utils/log/mealPhoto.ts';
const DRIVER = 'scripts/capture-screenshots-web.js';
const CJS = 'src/screens/coach/import-journey/__tests__/sideEffectGuards.cjs';

const kept = new Map();
const put = (f, text) => { if (!kept.has(f)) kept.set(f, fs.existsSync(abs(f)) ? fs.readFileSync(abs(f), 'utf8') : null); fs.mkdirSync(path.dirname(abs(f)), { recursive: true }); fs.writeFileSync(abs(f), text); };
const restore = () => { for (const [f, was] of kept) { if (was === null) fs.rmSync(abs(f)); else fs.writeFileSync(abs(f), was); } kept.clear(); };
const swap = (f, from, to) => { const t = fs.readFileSync(abs(f), 'utf8'); if (t.split(from).length !== 2) throw new Error(`not once in ${f}: ${from}`); put(f, t.replace(from, () => to)); };
const clean = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, '').replace(/\s+/g, ' ');

let n = 0;
function run(label, files, { env = {}, args = ['-i'] } = {}) {
  n += 1;
  const out = path.join(os.tmpdir(), `lsres-${n}.json`);
  const t0 = Date.now();
  const r = spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', '--ci', ...args, '--testSequencer', abs('zzls/order.js'), '--json', '--outputFile', out, '--runTestsByPath', ...files],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 29, timeout: 300000, env: { ...process.env, JEST_WORKER_ID: '', LS_ORDER: JSON.stringify(files), ...env } });
  say(`== ${label} (${Math.round((Date.now() - t0) / 1000)} s, exit ${r.status})`);
  if (!fs.existsSync(out)) { say(`no result: ${clean(r.stderr).slice(-600)}`); return; }
  const j = JSON.parse(fs.readFileSync(out, 'utf8'));
  for (const f of files) {
    const t = j.testResults.find((x) => x.name.endsWith(f));
    if (!t) { say(`   MISSING ${f}`); continue; }
    const bad = t.assertionResults.filter((a) => a.status === 'failed');
    say(`   ${t.status === 'passed' ? 'green' : 'RED  '} ${t.assertionResults.length - bad.length}/${t.assertionResults.length} ${f}`);
    if (t.status !== 'passed' && !bad.length) say(`        ${clean(t.message).slice(0, 300)}`);
    for (const b of bad.slice(0, 6)) say(`        x ${b.title.slice(0, 90)} :: ${clean(b.failureMessages[0]).slice(0, 200)}`);
  }
}
const step = (what, body) => { try { body(); } catch (e) { say(`STEP BROKE ${what}: ${e.message}`); } finally { restore(); } };

// A busy worker: after every touch of the page the answers that are under way land before the next line of the case runs.
const slowPage = (text, ms) => {
  const line = text.match(/^import \{([^}]*)\} from '@testing-library\/react-native';$/m);
  if (!line) throw new Error('no import line');
  const names = line[1].replace(/\bfireEvent\b/, 'fireEvent as lsFire') + (/\bact\b/.test(line[1]) ? '' : ', act');
  return text.replace(line[0], () => `import {${names}} from '@testing-library/react-native';
const lsSlow = async (r: unknown) => { const v = await r; await act(async () => { await new Promise((done) => setTimeout(done, ${ms})); }); return v; };
const fireEvent = Object.assign((...a: unknown[]) => lsSlow((lsFire as never as (...b: unknown[]) => unknown)(...a)), {
  press: (...a: unknown[]) => lsSlow((lsFire.press as never as (...b: unknown[]) => unknown)(...a)),
  changeText: (...a: unknown[]) => lsSlow((lsFire.changeText as never as (...b: unknown[]) => unknown)(...a)),
}) as never as typeof lsFire;`);
};

it('LS attack', () => {
  const head = (f) => fs.readFileSync(abs(f), 'utf8');

  step('order', () => {
    run('A1 head: the two old harm-doers first, then every photo suite, one process', [K, R, D, ...PHOTO]);
    put(K, base(K));
    run('A2 main: nameWraps virtual, then every photo suite', [K, ...PHOTO]);
  });
  step('order2', () => {
    put(K, base(K)); put(R, base(R));
    run('A3 main, turned round: a photo suite first, then nameWraps, then the rest', [PHOTO[0], K, R, ...PHOTO.slice(1)]);
  });
  step('face', () => {
    run('A4 head: Face ID suites and Settings, one process, both orders at once', [FACE[0], K1150, P, FACE[1], N]);
    put(P, base(P)); put(N, base(N));
    run('A5 main: noRedoSetup virtual first, then a real one, then parity', [K1150, N, P]);
    run('A6 main: parity first', [P, K1150, N, ...FACE]);
  });
  step('setup', () => {
    const probe = 'src/services/__tests__/zz.probe.test.ts';
    put(probe, `it('what a suite gets', () => {
  const audio = require('expo-audio'); const cal = require('expo-calendar/legacy');
  const viaApp = require('../voiceAudio').loadExpoAudio();
  require('fs').writeSync(2, 'PROBE ' + JSON.stringify({ audioIsFake: !!audio.__mock, appGetsSame: viaApp === audio, keys: Object.keys(audio).sort().join(), calIsFake: jest.isMockFunction(cal.createEventAsync), calKeys: Object.keys(cal).sort().join() }) + '\\n');
  expect([!!audio.__mock, viaApp === audio, jest.isMockFunction(cal.createEventAsync)]).toEqual([true, true, true]);
});`);
    run('B1 head: the set-up fakes', [probe, ...SETUP, probe]);
    put('jest.setup.js', base('jest.setup.js'));
    run('B2 main: the set-up fakes', [probe, ...SETUP]);
  });
  step('dayplans', () => {
    const s = (k) => `src/__tests__/zz${k}.packageContentAdd.test.tsx`;
    put(s(1), slowPage(base(D), 0));
    put(s(2), slowPage(base(D), 60));
    put(s(3), slowPage(head(D), 0));
    put(s(4), slowPage(head(D), 60));
    const from = "mockGet.mockImplementation(async (url: string, config?: { params?: { cursor?: string } }) => {";
    if (head(D).split(from).length !== 2) throw new Error('mockGet line');
    put(s(5), head(D).replace(from, () => `${from}\n    await new Promise((r) => setTimeout(r, 30));`));
    run('D main slow page 0 ms, main 60 ms, head 0 ms, head 60 ms, head slow server 30 ms', [1, 2, 3, 4, 5].map(s));
  });
  step('slow others', () => {
    const z = (f) => f.replace('.test.', '.zzslow.test.');
    put(z(P), slowPage(head(P), 60)); put(z(M2), slowPage(head(M2), 60));
    run('E head: Settings and the photo sheet on a slow page', [z(P), z(M2)]);
  });
  step('clock', () => {
    run('F head: every case starts 10 ms before midnight and a new year', [M1, M2, P, N, D], { args: ['-i', '--setupFilesAfterEnv', abs('jest.setup.js'), abs('zzls/clock.js')] });
  });
  step('names', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-77x88-'));
    run('G1 head: a size in the folder of the system itself', ['src/screenshots/__tests__/storeFrameFacts.test.ts', C], { env: { TMPDIR: tmp } });
    const other = spawn(process.execPath, ['-e', 'require("http").createServer((q, r) => r.end("x")).listen(8081)'], { stdio: 'ignore' });
    run('G2 head: a program holds port 8081 all the time', [C]);
    other.kill();
    put(C, base(C));
    run('G3 main: a size in the folder of the system itself', [C], { env: { TMPDIR: tmp } });
  });
  step('breaks 1', () => {
    swap(PHOTOSRC, "  kept = null;\n  void attach(photo, entryId, account);", "  void attach(photo, entryId, account);");
    swap(BIO, 'await setBiometricOptIn(next);', 'await setBiometricOptIn(true);');
    swap(PICK, 'if (rows.length === 0) {', 'if (rows.length === 0 || options.isFetching) {');
    swap(DRIVER, 'await page.waitForTimeout(300);', '');
    run('H1 breaks: one photo to two foods; the switch cannot be turned off; the kept list hidden while it reads; no wait after the clock moved', [M1, M2, P, D, C], { args: ['-w', '3'] });
  });
  step('breaks 2', () => {
    swap(PHOTOSRC, '    kept = photo;\n', '    kept = null;\n');
    swap(BIO, '    if (next) {', '    if (false) {');
    swap(PICK, 'refetchOnMount: "always"', 'refetchOnMount: false');
    swap(DRIVER, 'deviceScaleFactor: 3', 'deviceScaleFactor: 2');
    swap(DRIVER, 'if (png.readUInt32BE(16) !== size.width || png.readUInt32BE(20) !== size.height) {', 'if (false) {');
    run('H2 breaks: the photo is lost at the pick; no Face ID asked; the list is never read again; pictures of another size', [M1, M2, P, D, C], { args: ['-w', '3'] });
  });
  step('guard', () => {
    swap(CJS, "jest.mock('expo-clipboard', () => forbiddenModule);", "jest.mock('expo-clipboard', () => forbiddenModule, { virtual: true });");
    put('src/__tests__/zzb.test.ts', "jest.mock('expo-clipboard', () => ({}), { virtual: !0 });\nit('b', () => undefined);\n");
    put('src/__tests__/zzc.test.ts', "const virtual = true;\njest.doMock('expo-clipboard', () => ({}), { virtual });\nit('c', () => undefined);\n");
    put('zzother/zzf.test.ts', "jest.mock('expo-clipboard', () => ({}), { virtual: true });\nit('f', () => undefined);\n");
    run('J1 guard: four ways round it (a .cjs helper, !0, shorthand, another folder)', [G]);
    restore();
    put('src/utils/zzd.ts', "export const visit = { kind: 'call', virtual: true };\n");
    put('src/__tests__/zze.test.ts', "// Never { virtual: true } here.\nit('e', () => undefined);\n");
    run('J2 guard: two that are right (a field of the app, a comment)', [G]);
  });
  say('DONE');
}, 1380000);
