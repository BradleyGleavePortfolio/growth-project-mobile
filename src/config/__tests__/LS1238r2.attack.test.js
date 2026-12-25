/** LS-1238 round 2, probe: does the guard see what it must see? Runs the two guards in a child jest after one change each. */
const { spawnSync, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.join(__dirname, '../../..');
const APP = path.join(ROOT, 'app.json');
const GUARD = 'src/config/__tests__/iosPrivacyManifest.test.js';
const SECOND = 'src/config/__tests__/LS1238.precompiledPrivacy.test.js';
jest.setTimeout(600000);

function run() {
  const out = path.join(os.tmpdir(), `ls-${process.pid}-${Math.random()}.json`);
  spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', '--ci', '--runInBand', '--json', `--outputFile=${out}`, GUARD, SECOND], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, JEST_WORKER_ID: undefined } });
  const r = JSON.parse(fs.readFileSync(out, 'utf8'));
  const failed = r.testResults.flatMap((f) => f.assertionResults.filter((a) => a.status === 'failed').map((a) => `${path.basename(f.name).split('.')[0]}: ${a.title.slice(0, 60)} :: ${a.failureMessages.join(' ').replace(/\x1b\[[0-9;]*m/g, '').match(/^\s*[+-] .*$/gm)?.map((l) => l.trim()).join(' ') ?? ''}`));
  return { total: r.numTotalTests, failed };
}
const DISK = 'import Foundation\nlet free = try url.resourceValues(forKeys: [.volumeAvailableCapacityKey]).volumeAvailableCapacity\n';
function fake(name, { inFramework, source = true, scoped = false }) {
  const dir = path.join(ROOT, 'node_modules', name);
  const out = path.join(dir, 'prebuilds/output/release/xcframeworks');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fw-'));
  const fw = path.join(work, 'ZzFinished.xcframework/ios-arm64/ZzFinished.framework');
  fs.mkdirSync(fw, { recursive: true }); fs.mkdirSync(out, { recursive: true }); fs.mkdirSync(path.join(dir, 'ios'), { recursive: true });
  fs.writeFileSync(path.join(fw, 'ZzFinished'), '_NSURLVolumeAvailableCapacityKey');
  if (inFramework === 'yes') fs.writeFileSync(path.join(fw, 'PrivacyInfo.xcprivacy'), '<plist/>');
  if (inFramework === 'shadow') fs.writeFileSync(path.join(fw, '._PrivacyInfo.xcprivacy'), 'x');
  execFileSync('tar', ['-czf', path.join(out, 'ZzFinished.tar.gz'), '-C', work, 'ZzFinished.xcframework']);
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name, version: '1.0.0' }));
  fs.writeFileSync(path.join(dir, 'ios/ZzFinished.podspec'), "s.resource_bundles = {'Zz_privacy' => ['PrivacyInfo.xcprivacy']}");
  if (source) fs.writeFileSync(path.join(dir, 'ios/Zz.swift'), DISK);
  return () => fs.rmSync(dir, { recursive: true, force: true });
}
const app = fs.readFileSync(APP, 'utf8');
afterEach(() => fs.writeFileSync(APP, app));
function withApp(change) { const a = JSON.parse(app); change(a.expo.ios.privacyManifests); fs.writeFileSync(APP, JSON.stringify(a, null, 2)); }
const T = 'NSPrivacyAccessedAPITypes';

test('0 as it is: all green and it looked', () => { const r = run(); console.log('CASE0', JSON.stringify(r)); expect(r.failed).toEqual([]); expect(r.total).toBeGreaterThan(8); });
test('1 without disk space: both red, on the file-system package', () => { withApp((m) => { m[T] = m[T].filter((t) => !/DiskSpace/.test(t.NSPrivacyAccessedAPIType)); }); const r = run(); console.log('CASE1', JSON.stringify(r)); expect(r.failed.length).toBe(2); });
test('2 with one of the two reasons only: red', () => { withApp((m) => { m[T].find((t) => /DiskSpace/.test(t.NSPrivacyAccessedAPIType)).NSPrivacyAccessedAPITypeReasons = ['E174.1']; }); const r = run(); console.log('CASE2', JSON.stringify(r)); expect(r.failed.length).toBeGreaterThan(0); });
test('3 a reason nobody uses is declared too: red', () => { withApp((m) => { m[T].push({ NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryActiveKeyboards', NSPrivacyAccessedAPITypeReasons: ['54BD.1'] }); }); const r = run(); console.log('CASE3', JSON.stringify(r)); expect(r.failed.length).toBeGreaterThan(0); });
test.each([
  ['4 next finished package without its file', 'zz-finished', { inFramework: 'no' }, true],
  ['5 the same, scoped', '@zz/finished', { inFramework: 'no' }, true],
  ['6 the same, only a Mac shadow file', 'zz-finished', { inFramework: 'shadow' }, true],
  ['7 the same with its file', 'zz-finished', { inFramework: 'yes' }, false],
  ['8 no source beside it', 'zz-finished', { inFramework: 'no', source: false }, true],
  ['9 no source beside it, scoped', '@zz/finished', { inFramework: 'no', source: false }, true],
])('%s', (label, name, opts, red) => { const undo = fake(name, opts); let r; try { r = run(); } finally { undo(); } console.log('CASE' + label[0], JSON.stringify(r)); expect(r.failed.length > 0).toBe(red); });
