// LO round 2, throwaway: runs the two guards against made-up packages and a changed app.json.
const { spawnSync, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.join(__dirname, '../../..');
const NM = path.join(ROOT, 'node_modules');
const GUARDS = ['src/config/__tests__/iosPrivacyManifest.test.js', 'src/config/__tests__/LS1238.precompiledPrivacy.test.js'];
const PLIST = '<plist><dict/></plist>\n';

function run() {
  const out = path.join(os.tmpdir(), `lo-${Date.now()}-${Math.random()}.json`);
  spawnSync('npx', ['jest', ...GUARDS, '--json', `--outputFile=${out}`], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, CI: '1' } });
  const j = JSON.parse(fs.readFileSync(out, 'utf8'));
  const red = j.testResults.flatMap((f) => f.assertionResults.filter((a) => a.status === 'failed').map((a) => `${path.basename(f.name).slice(0, 6)}: ${a.title.slice(0, 60)} :: ${a.failureMessages.join(' ').replace(/\x1b\[[0-9;]*m/g, '').match(/^[+-].*$/gm)?.join(' ').slice(0, 260) ?? ''}`));
  return { total: j.numTotalTests, red };
}

/** A package with source that uses UserDefaults and disk space, a podspec that names its privacy file, and one finished framework. */
function fake(name, { inside = [], sub = 'release/xcframeworks', noSource = false } = {}) {
  const dir = path.join(NM, name);
  fs.mkdirSync(path.join(dir, 'ios'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name, version: '1.0.0' }));
  fs.writeFileSync(path.join(dir, 'ios/Fake.podspec'), "s.resource_bundles = {'Fake_privacy' => ['PrivacyInfo.xcprivacy']}\n");
  fs.writeFileSync(path.join(dir, 'ios/PrivacyInfo.xcprivacy'), PLIST);
  if (!noSource) fs.writeFileSync(path.join(dir, 'ios/Fake.swift'), 'let a = ProcessInfo.processInfo.systemUptime\n');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fw-'));
  const fw = path.join(tmp, 'Fake.xcframework/ios-arm64/Fake.framework');
  fs.mkdirSync(fw, { recursive: true });
  fs.writeFileSync(path.join(fw, 'Fake'), noSource ? 'x\0activeInputModes\0' : 'nothing');
  for (const f of inside) {
    fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true });
    fs.writeFileSync(path.join(tmp, f), PLIST);
  }
  const out = path.join(dir, 'prebuilds/output', sub);
  fs.mkdirSync(out, { recursive: true });
  execFileSync('tar', ['-czf', path.join(out, 'Fake.tar.gz'), '-C', tmp, 'Fake.xcframework']);
  return () => fs.rmSync(dir, { recursive: true, force: true });
}
const APP = path.join(ROOT, 'app.json');
function withApp(change) {
  const old = fs.readFileSync(APP, 'utf8');
  const j = JSON.parse(old);
  change(j.expo.ios.privacyManifests.NSPrivacyAccessedAPITypes, j);
  fs.writeFileSync(APP, JSON.stringify(j, null, 2));
  return () => fs.writeFileSync(APP, old);
}
function moved(from) {
  const to = path.join(os.tmpdir(), `moved-${Date.now()}`);
  fs.cpSync(from, to, { recursive: true });
  fs.rmSync(from, { recursive: true, force: true });
  return () => fs.cpSync(to, from, { recursive: true });
}

const IN = 'Fake.xcframework/ios-arm64/Fake.framework/PrivacyInfo.xcprivacy';
const CASES = [
  ['A nothing changed', () => () => {}, 'green'],
  ['B app.json without disk space', () => withApp((l) => l.splice(l.findIndex((t) => /DiskSpace/.test(t.NSPrivacyAccessedAPIType)), 1)), 'red'],
  ['C app.json with one of the two reasons', () => withApp((l) => l.find((t) => /DiskSpace/.test(t.NSPrivacyAccessedAPIType)).NSPrivacyAccessedAPITypeReasons.pop()), 'red'],
  ['D next package, framework without its file', () => fake('zz-fake'), 'red'],
  ['E the same, scoped name', () => fake('@zz/fake'), 'red'],
  ['F file only in the simulator part', () => fake('zz-fake', { inside: ['Fake.xcframework/ios-arm64_x86_64-simulator/Fake.framework/PrivacyInfo.xcprivacy'] }), 'red'],
  ['G only a Mac shadow file', () => fake('zz-fake', { inside: ['Fake.xcframework/ios-arm64/Fake.framework/._PrivacyInfo.xcprivacy'] }), 'red'],
  ['H framework holds its file', () => fake('zz-fake', { inside: [IN] }), 'green'],
  ['I no source, only the framework, a call for the active keyboards', () => fake('zz-fake', { noSource: true }), 'red'],
  ['J framework in a folder with version numbers', () => fake('zz-fake', { sub: '1.0.0/0.85.3/1.0/release/xcframeworks' }), 'red'],
  ['K the finished ExpoFileSystem is gone (built from source)', () => moved(path.join(NM, 'expo-file-system/prebuilds')), 'red'],
];

test('attack', () => {
  const lines = [];
  let bad = 0;
  for (const [name, make, want] of CASES) {
    const undo = make();
    let r;
    try { r = run(); } finally { undo(); }
    const got = r.red.length ? 'red' : 'green';
    if (got !== want) bad += 1;
    lines.push(`${got === want ? 'as wanted' : 'NOT AS WANTED'} | ${name} | want ${want} got ${got} of ${r.total} | ${r.red.join(' // ')}`);
  }
  // each line as its own error, so that the lane's short log shows it
  throw new Error(`\n${lines.map((l) => `● ${l}`).join('\n')}\nnot as wanted: ${bad}`);
}, 500000);
