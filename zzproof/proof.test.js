/**
 * MEAL-PHOTO-TEST-M, proof only, on a throwaway branch. Runs jest inside jest: each case below is one run of its own, with the
 * order of the suites in one worker fixed. "old" is the suite as it stands on main 1dadeed1.
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const at = (f) => path.join(ROOT, f);
const T0 = Date.now();
const say = (s) => process.stdout.write(`PROOF ${s}\n`);
const PHOTO = 'src/utils/log/__tests__/mealPhotoRepeat.lo992r1.test.ts';
const MEAL = 'src/components/log/__tests__/ls992r1.mealChangeKeepsPhoto.btest.test.tsx';
const WRAPS = 'src/screens/client/kitchen/__tests__/LO_SMS1.b1.nameWraps.test.tsx';
const FRAMES = 'src/screenshots/__tests__/storeFrameRoutes.test.tsx';
const PARITY = 'src/screens/client/settings/__tests__/SettingsScreen.parity.test.tsx';
const CONSENT = 'src/lib/ai/__tests__/consentK1150.test.tsx';
const PLANS = 'src/__tests__/packageContentAdd.test.tsx';
const DRIVER = 'src/screenshots/__tests__/captureDriver.test.ts';
const GUARD = 'src/__tests__/installedFakes.guard.test.ts';
const read = (f) => fs.readFileSync(at(f), 'utf8');
const old = (f) => read(`zzproof/old/${path.basename(f)}.txt`);

function jestRun(label, files, { order, seed, args = [] } = {}) {
  const env = { ...process.env, CI: '1', ZZ_SEED: String(seed || 1) };
  for (const k of ['JEST_WORKER_ID', 'NODE_ENV', 'ZZ_ORDER']) delete env[k];
  if (order) env.ZZ_ORDER = JSON.stringify(files);
  const start = Date.now();
  return new Promise((resolve) => {
    let out = '';
    const p = spawn(process.execPath, ['node_modules/jest/bin/jest.js', '--ci', '--silent', '--cacheDirectory=/tmp/zzcache', '--testSequencer=./zzproof/seq.js', ...args, '--runTestsByPath', ...files], { cwd: ROOT, env });
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    p.on('close', (status) => {
      out = out.replace(/\x1b\[[0-9;]*m/g, '');
      const sum = (out.match(/^(Test Suites|Tests):.*$/gm) || []).join(' | ');
      const red = [...new Set((out.match(/^\s+● .+$/gm) || []).map((l) => l.trim().slice(0, 150)))];
      const why = [...new Set((out.match(/^\s+(TypeError: .+|Unable to find .+|Number of calls: .+|\+ .+Wrong PNG size.+|Expected: .+|Received: .+)$/gm) || []).map((l) => l.trim().slice(0, 130)))];
      say(`${label}: exit ${status}, ${Math.round((Date.now() - start) / 1000)} s, ${sum}`);
      for (const r of red.slice(0, 6)) say(`   red: ${r}`);
      for (const w of why.slice(0, 4)) say(`   why: ${w}`);
      if (status !== 0 && !red.length) say(`   out: ${out.slice(-1500)}`);
      resolve({ status, out, red, passed: Number((sum.match(/Test Suites:.*?(\d+) passed/) || [])[1] || 0) });
    });
  });
}
/** `f` with other text while `body` runs. */
async function withText(changes, body) {
  const before = Object.keys(changes).map((f) => [f, read(f)]);
  for (const [f, text] of Object.entries(changes)) fs.writeFileSync(at(f), text);
  try { return await body(); } finally { for (const [f, text] of before) fs.writeFileSync(at(f), text); }
}
const swap = (f, a, b, text = read(f)) => { if (text.split(a).length !== 2) throw new Error(`not once in ${f}: ${a}`); return text.replace(a, () => b); };
const slow = (text) => swap(PLANS, "    expect(page.getByLabelText('Day 7, 2 meals')).toBeTruthy();\n",
  "    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });\n    expect(page.getByLabelText('Day 7, 2 meals')).toBeTruthy();\n", text);
const one = ['--runInBand'];
const copies = (f, n, text = read(f)) => Array.from({ length: n }, (_, i) => {
  const name = `${path.dirname(f)}/zz${String(i).padStart(3, '0')}.${path.basename(f)}`;
  fs.writeFileSync(at(name), text); return name;
});

jest.setTimeout(24 * 60000);
let driver100;
beforeAll(() => {
  // The driver's suite holds a port of the machine, so its copies run one after another, beside the rest.
  driver100 = (async () => {
    const all = copies(DRIVER, 100); let done = 0; let red = 0; let last = 0;
    for (let i = 0; i < 100; i += 10) {
      if ((Date.now() - T0) / 1000 + last > 19.5 * 60) break;
      const t = Date.now();
      const r = await jestRun(`100 times, the store capture driver, copies ${i + 1} to ${i + 10}`, all.slice(i, i + 10), { args: one });
      last = (Date.now() - t) / 1000; done += r.passed; if (r.status) red += 1;
    }
    return { done, red };
  })();
});

describe('red on purpose, with the suites as they stand on main', () => {
  it('the photo suites after a virtual fake in the same worker', () => withText({ [WRAPS]: old(WRAPS) }, async () => {
    const r = await jestRun('OLD nameWraps, then the photo suites', [WRAPS, PHOTO, MEAL], { order: true, args: one });
    expect([r.status, r.red.length]).toEqual([1, 2]);
    expect(r.out).toContain("Cannot read properties of undefined (reading 'canceled')");
    const s = await jestRun('OLD the photo suites, then nameWraps', [PHOTO, MEAL, WRAPS], { order: true, args: one });
    expect(s.status).toBe(0);
  }));
  it('the photo suites after the store frames in the same worker', () => withText({ [FRAMES]: old(FRAMES) }, async () => {
    const r = await jestRun('OLD storeFrameRoutes, then the photo suites', [FRAMES, PHOTO, MEAL], { order: true, args: one });
    expect(r.status).toBe(1);
  }));
  it('the settings suite with a virtual fake, after another suite of that page', () => withText({ [PARITY]: old(PARITY) }, async () => {
    const r = await jestRun('OLD consent, then settings parity', [CONSENT, PARITY], { order: true, args: one });
    expect(r.status).toBe(1);
    expect(r.out).toContain('Number of calls: 0');
    const s = await jestRun('OLD settings parity, then consent', [PARITY, CONSENT], { order: true, args: one });
    expect(s.status).toBe(0);
  }));
  it('the list of day plans on a slow turn', () => withText({ [PLANS]: slow(old(PLANS)) }, async () => {
    const r = await jestRun('OLD day plans, slow turn', [PLANS], { args: one });
    expect(r.status).toBe(1);
    expect(r.out).toContain('Unable to find an element with accessibility label: Day 7, 2 meals');
  }));
  it('the store capture driver in a folder whose name holds a size', async () => {
    const f = 'src/screenshots/__tests__/zzold.captureDriver.test.ts';
    fs.writeFileSync(at(f), swap(DRIVER, "'capture-driver-'", "'capture-driver-1x2-'", old(DRIVER)));
    const r = await jestRun('OLD capture driver, folder with 1x2', [f], { args: [...one, '-t', 'opens every frame in UTC'] });
    expect(r.status).toBe(1);
    expect(r.out).toContain('Wrong PNG size');
  });
  it('the guard, when one virtual fake comes back', () => withText({ [WRAPS]: old(WRAPS) }, async () => {
    expect((await jestRun('guard with a virtual fake', [GUARD], { args: one })).status).toBe(1);
  }));
});

describe('green with the cure, in the same disturbance', () => {
  it('each of them', async () => {
    expect((await jestRun('CURE nameWraps and store frames, then the photo suites', [WRAPS, FRAMES, PHOTO, MEAL], { order: true, args: one })).status).toBe(0);
    expect((await jestRun('CURE consent, then settings parity', [CONSENT, PARITY], { order: true, args: one })).status).toBe(0);
    await withText({ [PLANS]: slow(read(PLANS)) }, async () => {
      expect((await jestRun('CURE day plans, slow turn', [PLANS], { args: one })).status).toBe(0);
    });
    expect((await jestRun('guard', [GUARD], { args: one })).status).toBe(0);
  });
});

describe('a break of what the case holds is still red', () => {
  it.each([
    ['Repeat no longer gives the photo to a food', PHOTO, 'src/utils/log/quickLog.ts', '  mealPhotoAfterSave({ date, meal_type: mealType }, ids.find((id) => id !== null) ?? null);\n', ''],
    ['a kept photo no longer follows the meal choice', MEAL, 'src/utils/log/mealPhoto.ts', '  if (kept) kept.mealType = mealType;\n', '  void mealType;\n'],
    ['the fingerprint switch no longer keeps the answer', PARITY, 'src/components/BiometricUnlockSetting.tsx', '    await setBiometricOptIn(next);\n', ''],
    ['the day plans no longer share the list of the meal pages', PLANS, 'src/screens/coach/programs/ProgramAssetPicker.tsx', 'assetType === "meal_plan" ? ["daily-meal-plans"] : [', '['],
    ['the photo frames are drawn in the zone of the machine', DRIVER, 'scripts/capture-screenshots-web.js', "timezoneId: 'UTC', ", ''],
    ['the pictures go into a folder of another size', DRIVER, 'scripts/capture-screenshots-web.js', 'const dir = path.join(out, `${size.width}x${size.height}`);', 'const dir = path.join(out, `${size.height}x${size.width}`);'],
  ])('%s', async (label, suite, file, a, b) => {
    if (suite === DRIVER) { // its own copy of script and suite: the hundred runs beside this one read the true ones
      const n = label.includes('zone') ? 1 : 2;
      fs.writeFileSync(at(`scripts/zzbreak${n}.js`), swap(file, a, b));
      const f = `src/screenshots/__tests__/zzbreak${n}.test.ts`;
      fs.writeFileSync(at(f), swap(DRIVER, "'../../../scripts/capture-screenshots-web.js'", `'../../../scripts/zzbreak${n}.js'`));
      expect((await jestRun(`BREAK ${label}`, [f], { args: [...one, '-t', 'opens every frame in UTC'] })).status).toBe(1);
      return;
    }
    await withText({ [file]: swap(file, a, b) }, async () => {
      expect((await jestRun(`BREAK ${label}`, [suite], { args: one })).status).toBe(1);
    });
  });
});

describe('a hundred times', () => {
  it('alone, in one worker: the photo suite', async () => {
    const r = await jestRun('100 times, mealPhotoRepeat alone, one worker', copies(PHOTO, 100), { args: one });
    expect([r.status, r.passed]).toEqual([0, 100]);
  });
  it('among their neighbours, shuffled, in two workers', async () => {
    const near = ['src/utils/log/__tests__', 'src/screens/client/kitchen/__tests__', 'src/screens/client/settings/__tests__'].flatMap((d) => fs.readdirSync(at(d)).filter((n) => /\.test\.tsx?$/.test(n) && !n.startsWith('zz')).map((n) => `${d}/${n}`));
    const hundred = [PHOTO, MEAL, PARITY, PLANS].flatMap((f) => copies(f, 100));
    const fakes = [...copies(WRAPS, 20), ...copies(CONSENT, 20), FRAMES];
    const files = [...hundred, ...fakes, ...near];
    const r = await jestRun(`100 times each, mealPhotoRepeat, mealChangeKeepsPhoto, SettingsScreen.parity, packageContentAdd, shuffled among ${fakes.length + near.length} others, two workers`, files, { seed: 1224, args: ['--maxWorkers=2'] });
    expect([r.status, r.passed]).toEqual([0, files.length]);
  });
  it('the store capture driver, one after another', async () => {
    const r = await driver100;
    say(`the store capture driver: ${r.done} runs green, ${r.red} batches red`);
    expect(r).toEqual({ done: 100, red: 0 });
  });
});
