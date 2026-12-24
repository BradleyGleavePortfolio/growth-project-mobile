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

it('LS attack 2', () => {
  const head = (f) => fs.readFileSync(abs(f), 'utf8');
  const VICTIMS = JSON.parse(process.env.LS_VICTIMS || 'null') || require('./victims.json');
  const SETUPVIEW = 'src/screens/coach/import-journey/__tests__/ImportSetupView.test.tsx';
  step('cjs', () => {
    run('K0 head: ImportSetupView first, then suites with their own fake of the safe area', [SETUPVIEW, ...VICTIMS]);
    swap(CJS, "bottom: 0, left: 0, right: 0 }) }));", "bottom: 0, left: 0, right: 0 }) }), { virtual: true });");
    run('K1 the .cjs helper fakes it as virtual: the same order', [SETUPVIEW, ...VICTIMS]);
    run('K2 the guard then', [G]);
    swap(G, '/\\.[jt]sx?$/.test(file)))', '/\\.[cm]?[jt]sx?$/.test(file)))');
    run('K3 the guard that reads .cjs and .mjs too', [G]);
    const c = kept.get(CJS); fs.writeFileSync(abs(CJS), c);
    run('K4 that guard on the clean tree', [G]);
  });
  step('main survivors', () => {
    put(C, base(C)); put(P, base(P));
    swap(BIO, '    if (next) {', '    if (false) {');
    swap(DRIVER, 'deviceScaleFactor: 3', 'deviceScaleFactor: 2');
    swap(DRIVER, 'if (png.readUInt32BE(16) !== size.width || png.readUInt32BE(20) !== size.height) {', 'if (false) {');
    run('L1 suites of main: no Face ID asked; pictures of another size', [P, C]);
  });
  step('stand-in like a browser', () => {
    swap(C, "const [width, height] = path.basename(path.dirname(file)).split('x').map(Number);", "const [width, height] = [options.viewport.width, options.viewport.height].map((side) => Math.round(side * options.deviceScaleFactor));");
    run('L2 head, stand-in takes the size from what the driver asked of the browser', [C]);
    swap(DRIVER, 'deviceScaleFactor: 3', 'deviceScaleFactor: 2');
    run('L3 the same with the wrong scale in the driver', [C]);
  });
  step('main slow server', () => {
    const from = "mockGet.mockImplementation(async (url: string, config?: { params?: { cursor?: string } }) => {";
    put('src/__tests__/zz6.packageContentAdd.test.tsx', base(D).replace(from, () => `${from}\n    await new Promise((r) => setTimeout(r, 30));`));
    run('L4 main, slow server 30 ms', ['src/__tests__/zz6.packageContentAdd.test.tsx']);
  });
  say('DONE');
}, 1380000);
