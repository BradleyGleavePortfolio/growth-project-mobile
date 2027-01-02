/**
 * LS-1238 round 1, B1. Apple takes no upload that uses a required-reason API without a reason (since May 1 2024).
 *
 * iosPrivacyManifest.test.js trusts every pod whose podspec bundles a PrivacyInfo.xcprivacy: React Native's pod install
 * copies those reasons into the app's own file. That holds for a pod built from source. The SDK 56 Podfile takes a
 * package that ships prebuilds/ as a finished framework instead (EXPO_USE_PRECOMPILED_MODULES), the pod's folder is then
 * the unpacked archive, and a file that is not in the archive reaches neither the framework nor the app.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const NM = path.join(__dirname, '../../../node_modules');
const declared = new Set(
  require('../../../app.json').expo.ios.privacyManifests.NSPrivacyAccessedAPITypes.map((t) => t.NSPrivacyAccessedAPIType),
);

// The other cure: package.json builds the package from source, and pod install then copies its reasons as before.
const fromSource = require('../../../package.json').expo?.autolinking?.ios?.buildFromSource ?? [];
/** The script takes the pod's name or the package's (expo-modules-autolinking, precompiled_modules.rb, build_from_source?). */
const isFromSource = (...names) => fromSource.some((pattern) => names.some((name) => new RegExp(`^${pattern}$`).test(name)));

/** The files of a .tar.gz, name to content. */
function unpack(file) {
  const tar = zlib.gunzipSync(fs.readFileSync(file));
  const files = {};
  for (let at = 0; at + 512 <= tar.length && tar[at] !== 0; ) {
    const field = (from, size) => tar.toString('latin1', at + from, at + from + size).split('\0')[0];
    const size = parseInt(field(124, 12), 8) || 0;
    const name = [field(345, 155), field(0, 100)].filter(Boolean).join('/');
    if (field(156, 1) === '0' || field(156, 1) === '') files[name] = tar.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

/** The names the linker keeps in a finished framework for Apple's list of required-reason APIs. */
const CALLS = {
  NSPrivacyAccessedAPICategoryDiskSpace: ['_NSFileSystemFreeSize', '_NSFileSystemSize', '_NSURLVolumeAvailableCapacity', '_NSURLVolumeTotalCapacityKey'],
  NSPrivacyAccessedAPICategoryFileTimestamp: ['_NSFileCreationDate', '_NSFileModificationDate'],
  NSPrivacyAccessedAPICategoryUserDefaults: ['_OBJC_CLASS_$_NSUserDefaults'],
};

const archives = fs.readdirSync(NM)
  .map((name) => [name, path.join(NM, name, 'prebuilds/output/release/xcframeworks')])
  .filter(([, dir]) => fs.existsSync(dir))
  .flatMap(([from, dir]) => fs.readdirSync(dir).filter((f) => f.endsWith('.tar.gz')).map((f) => [f.replace('.tar.gz', ''), path.join(dir, f), from]));

test('the packages that come precompiled are found', () => {
  expect(archives.map(([name]) => name)).toEqual(expect.arrayContaining(['ExpoFileSystem', 'ExpoVideo']));
});

test.each(archives)('%s: each required-reason API in the finished framework has a reason in its own file or in app.json', (name, file, from) => {
  if (isFromSource(name, from)) return;
  const files = unpack(file);
  if (Object.keys(files).some((f) => /ios-arm64\/.*\/PrivacyInfo\.xcprivacy$/.test(f) && !path.basename(f).startsWith('._'))) return;
  const code = files[Object.keys(files).find((f) => f.endsWith(`ios-arm64/${name}.framework/${name}`))];
  expect(code).toBeDefined();
  const uses = Object.keys(CALLS).filter((category) => CALLS[category].some((call) => code.includes(call)));
  expect(uses.filter((category) => !declared.has(category))).toEqual([]);
});

// CHAT-PHOTO-M, C1 of both reviews: beside its own framework a package can bring those of other makers (prebuilds/spm-deps),
// SDWebImage for one, which Apple names in its list of parts that must hold their own privacy file. app.json cannot give it for them.
test('each framework of another maker that a finished package brings holds its own privacy file', () => {
  const brought = archives.filter(([name, , from]) => !isFromSource(name, from)).flatMap(([, file, from]) => {
    const deps = path.join(file, '../../../../spm-deps');
    return (fs.existsSync(deps) ? fs.readdirSync(deps) : []).map((part) => [from, part, path.join(deps, part, 'release', `${part}.xcframework`, 'ios-arm64')]);
  });
  const bare = brought.filter(([, , dir]) => !fs.readdirSync(dir, { recursive: true }).some((f) => /(^|\/)PrivacyInfo\.xcprivacy$/.test(String(f))));
  expect(bare.map(([from, part]) => `${from}: ${part}`)).toEqual([]);
});
