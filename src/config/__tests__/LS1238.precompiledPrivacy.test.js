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
  .map((name) => path.join(NM, name, 'prebuilds/output/release/xcframeworks'))
  .filter((dir) => fs.existsSync(dir))
  .flatMap((dir) => fs.readdirSync(dir).filter((f) => f.endsWith('.tar.gz')).map((f) => [f.replace('.tar.gz', ''), path.join(dir, f)]));

test('the packages that come precompiled are found', () => {
  expect(archives.map(([name]) => name)).toEqual(expect.arrayContaining(['ExpoFileSystem', 'ExpoVideo']));
});

test.each(archives)('%s: each required-reason API in the finished framework has a reason in its own file or in app.json', (name, file) => {
  if (fromSource.some((pattern) => new RegExp(`^${pattern}$`).test(name))) return;
  const files = unpack(file);
  if (Object.keys(files).some((f) => /ios-arm64\/.*\/PrivacyInfo\.xcprivacy$/.test(f) && !path.basename(f).startsWith('._'))) return;
  const code = files[Object.keys(files).find((f) => f.endsWith(`ios-arm64/${name}.framework/${name}`))];
  expect(code).toBeDefined();
  const uses = Object.keys(CALLS).filter((category) => CALLS[category].some((call) => code.includes(call)));
  expect(uses.filter((category) => !declared.has(category))).toEqual([]);
});
