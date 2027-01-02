/**
 * STORE-04 / STORE-05 (M4a): the iOS privacy manifest (expo.ios.privacyManifests,
 * merged into PrivacyInfo.xcprivacy by @expo/config-plugins withPrivacyInfo).
 *
 * Required-reason APIs: a pod whose podspec bundles its own PrivacyInfo.xcprivacy
 * declares itself (the SDK 56 Podfile aggregates those into the app manifest).
 * That holds for a pod built from source. A package with a prebuilds/ folder is
 * taken as a finished framework, and then only the framework's own file counts, and
 * that of each framework of another maker it brings (prebuilds/spm-deps).
 * Every other installed pod that calls one of these APIs must be declared here,
 * so a new dependency with an undeclared call fails this test.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '../../..');
const NM = path.join(ROOT, 'node_modules');
const manifest = require('../../../app.json').expo.ios.privacyManifests;
const configure = require('../../../app.config');
const { patchSource, patchPackage } = require('../../../scripts/patch-expo-sqlite-fstatfs');

const CATEGORY = {
  UserDefaults: /\b(NS)?UserDefaults\b/,
  FileTimestamp:
    /contentModificationDateKey|creationDateKey|contentAccessDateKey|NSFile(Creation|Modification)Date|FileAttributeKey\.(creationDate|modificationDate)|getattrlist|[^\w.](f|l)?stat\(/,
  SystemBootTime: /systemUptime|mach_absolute_time/,
  DiskSpace: /volume(Available|Total)Capacity|NSFileSystem(Free)?Size|[^\w.]f?statv?fs\(/,
  ActiveKeyboards: /activeInputModes/,
};

// Pods without their own manifest: category -> reason (or reasons), with the call that needs it.
const UNCOVERED = {
  '@stripe/stripe-react-native': { UserDefaults: 'CA92.1' }, // ios/StripeSdkImpl.swift:170
  'expo-document-picker': { FileTimestamp: '3B52.1' }, // ios/DocumentPickerModule.swift:136, user-picked file
  // ios/Legacy/FileSystemLegacyModule.swift:317,333. The package's own PrivacyInfo.xcprivacy gives these two reasons, but
  // its finished framework (56.0.8) comes without that file. When a newer one brings it, keep the category all the same
  // while AsyncStorage 3 is here: its SharedAsyncStorage.xcframework (SQLite) calls statfs, and its file gives no reason for it.
  'expo-file-system': { DiskSpace: ['E174.1', '85F4.1'] },
  'expo-eas-client': { UserDefaults: 'CA92.1' }, // ios/EASClient/EASClientID.swift:10
  'expo-sharing': { UserDefaults: 'CA92.1' }, // ios/SharingModule.swift:95, app-group suite unused (no app group)
  // vendor/sqlite3/sqlite3.c (compiled into the pod): fstat/stat on the app's own
  // database files. Its only iOS disk-space call (fstatfs in unixOpen) is compiled
  // out by scripts/patch-expo-sqlite-fstatfs.js (postinstall).
  'expo-sqlite': { FileTimestamp: 'C617.1' },
  'expo-updates': { UserDefaults: 'CA92.1' }, // ios/EXUpdates/UpdatesConfigOverride.swift:15
  'expo-video': { UserDefaults: 'CA92.1', FileTimestamp: 'C617.1' }, // ios/Cache/VideoCacheManager.swift:11,173
};

// SQLite's amalgamation: keep only the lines its iOS build compiles (podspec sets
// SQLITE_ENABLE_LOCKING_STYLE=0; the QNX branch never builds), comments dropped.
const NOT_ON_IOS = new Set(['SQLITE_ENABLE_LOCKING_STYLE', 'defined(__APPLE__) && SQLITE_ENABLE_LOCKING_STYLE', '!(!defined(__QNXNTO__))']);
function builtForIos(text) {
  const stack = [];
  const out = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\/\*.*?\*\//g, '').trim();
    const d = line.match(/^#\s*(if|ifdef|ifndef|elif|else|endif)\b\s*(.*)$/);
    if (!d) {
      if (!stack.some((c) => NOT_ON_IOS.has(c))) out.push(line);
    } else if (d[1] === 'endif') stack.pop();
    else if (d[1] === 'else' || d[1] === 'elif') stack.push(`!(${stack.pop()})`);
    else stack.push({ if: d[2], ifdef: `defined(${d[2]})`, ifndef: `!defined(${d[2]})` }[d[1]]);
  }
  return out.join('\n');
}

const SKIP_DIRS = new Set(['android', 'node_modules', 'example', 'Tests', 'tests', '__tests__', 'build', 'lib']);
function nativeSources(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) nativeSources(full, out);
    } else if (/\.(m|mm|swift|h|c|cpp)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function installedPods() {
  const names = [];
  for (const name of fs.readdirSync(NM)) {
    if (name.startsWith('.')) continue;
    if (name.startsWith('@')) fs.readdirSync(path.join(NM, name)).forEach((n) => names.push(`${name}/${n}`));
    else names.push(name);
  }
  return names
    .filter((name) => name !== 'react-native') // core reasons are added by the Podfile aggregation itself
    .map((name) => {
      const dir = path.join(NM, name);
      const podspecs = ['.', 'ios', 'apple']
        .map((sub) => path.join(dir, sub))
        .filter((d) => fs.existsSync(d) && fs.statSync(d).isDirectory())
        .flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith('.podspec')).map((f) => path.join(d, f)));
      return { name, dir, podspecs };
    })
    .filter((pod) => pod.podspecs.length > 0);
}

/** The finished frameworks a package brings; the SDK 56 Podfile takes them in the place of its source. */
function finishedFrameworks(dir) {
  const out = path.join(dir, 'prebuilds/output/release/xcframeworks');
  return fs.existsSync(out) ? fs.readdirSync(out).filter((f) => f.endsWith('.tar.gz')).map((f) => path.join(out, f)) : [];
}
const holdsItsPrivacyFile = (archive) =>
  /\/ios-arm64\/.*\/PrivacyInfo\.xcprivacy$/m.test(execFileSync('tar', ['-tzf', archive], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));

/** package.json has these built from source; the pod's name counts and the package's (precompiled_modules.rb, build_from_source?). */
const FROM_SOURCE = (require('../../../package.json').expo?.autolinking?.ios?.buildFromSource ?? []).map((p) => new RegExp(`^${p}$`));
const isFromSource = ({ name, podspecs }) =>
  [name, ...podspecs.map((p) => path.basename(p, '.podspec'))].some((n) => FROM_SOURCE.some((re) => re.test(n)));

/** The finished frameworks of other makers that come with a package, without a privacy file in their part for the phone. */
function broughtWithoutFile({ dir }) {
  const deps = path.join(dir, 'prebuilds/spm-deps');
  const parts = fs.existsSync(deps) ? fs.readdirSync(deps) : [];
  return parts.filter((n) => !fs.readdirSync(path.join(deps, n, 'release', `${n}.xcframework`, 'ios-arm64'), { recursive: true })
    .some((f) => path.basename(String(f)) === 'PrivacyInfo.xcprivacy'));
}

/** Do the pod's own reasons reach the app? */
function declaresItself(pod) {
  const { dir, podspecs } = pod;
  const finished = isFromSource(pod) ? [] : finishedFrameworks(dir);
  if (finished.length) return finished.every(holdsItsPrivacyFile) && !broughtWithoutFile(pod).length;
  return podspecs.some((p) => fs.readFileSync(p, 'utf8').includes('PrivacyInfo.xcprivacy'));
}

describe('M4a: iOS privacy manifest', () => {
  test('a finished package brings no framework of another maker without its privacy file, or it is built from source', () => {
    const without = installedPods().filter((pod) => !isFromSource(pod)).flatMap((pod) => broughtWithoutFile(pod).map((n) => `${pod.name}: ${n}`));
    expect(without).toEqual([]);
  });

  test('required-reason APIs of pods without their own manifest are declared, and nothing else', () => {
    const found = {};
    for (const pod of installedPods()) {
      if (declaresItself(pod)) continue;
      const text = nativeSources(pod.dir)
        .map((f) => (f.endsWith('sqlite3.c') ? builtForIos(fs.readFileSync(f, 'utf8')) : fs.readFileSync(f, 'utf8')))
        .join('\n');
      const used = Object.keys(CATEGORY).filter((c) => CATEGORY[c].test(text));
      if (used.length) found[pod.name] = used.sort();
    }
    const expected = Object.fromEntries(
      Object.entries(UNCOVERED).map(([name, reasons]) => [name, Object.keys(reasons).sort()]),
    );
    expect(found).toEqual(expected);

    const declared = {};
    for (const t of manifest.NSPrivacyAccessedAPITypes) {
      declared[t.NSPrivacyAccessedAPIType.replace('NSPrivacyAccessedAPICategory', '')] = t.NSPrivacyAccessedAPITypeReasons;
    }
    const needed = {};
    for (const reasons of Object.values(UNCOVERED)) {
      for (const [category, reason] of Object.entries(reasons)) {
        needed[category] = [...new Set([...(needed[category] || []), ...[].concat(reason)])];
      }
    }
    expect(Object.keys(declared).sort()).toEqual(Object.keys(needed).sort());
    for (const category of Object.keys(needed)) {
      expect([...declared[category]].sort()).toEqual([...needed[category]].sort());
    }
  });

  describe('expo-sqlite fstatfs patch (postinstall)', () => {
    const dir = path.join(NM, 'expo-sqlite');
    const vendored = ['sqlite3', 'sqlcipher'].map((v) => fs.readFileSync(path.join(dir, 'vendor', v, 'sqlite3.c'), 'utf8'));
    const unixOpen = (src) => src.slice(src.indexOf('\nstatic int unixOpen('), src.indexOf('\n}\n', src.indexOf('\nstatic int unixOpen(')));

    test('the installed SQLite copies build no statfs/fstatfs call for iOS', () => {
      expect(fs.readFileSync(path.join(dir, 'ios/ExpoSQLite.podspec'), 'utf8')).toContain('-DSQLITE_ENABLE_LOCKING_STYLE=0');
      for (const src of vendored) {
        expect(unixOpen(src)).toContain('#if SQLITE_ENABLE_LOCKING_STYLE\n  if( fstatfs(fd, &fsInfo) == -1 ){');
        expect(builtForIos(unixOpen(src))).not.toMatch(/statv?fs/);
        expect(builtForIos(src)).not.toMatch(CATEGORY.DiskSpace);
      }
    });

    test('a second run is a no-op', () => {
      for (const src of vendored) expect(patchSource(src)).toBe(src);
    });

    test('fails loudly on unexpected source text or another version', () => {
      const changed = vendored[0].replace('#if SQLITE_ENABLE_LOCKING_STYLE\n  if( fstatfs', '#if defined(__APPLE__)\n  if( fstatfs');
      expect(() => patchSource(changed)).toThrow('unixOpen() source changed');
      expect(() => patchSource('int main(void) { return 0; }\n')).toThrow('unixOpen() not found');
      const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'expo-sqlite-'));
      fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ version: '56.0.6' }));
      expect(() => patchPackage(tmp)).toThrow('Revalidate the expo-sqlite fstatfs patch for version 56.0.6');
    });
  });

  test('no tracking and no tracking domains', () => {
    expect(manifest.NSPrivacyTracking).toBe(false);
    expect(manifest.NSPrivacyTrackingDomains).toEqual([]);
  });

  // Collected type -> purposes, and the code that collects it (file must contain the anchor).
  // The types, links and purposes are the approved App Privacy form's (owner #ALM-E168, choice 3 for the marketing
  // purpose; planning/store/APP_PRIVACY_ANSWERS_V1.md section 2 in the records repo).
  // `also`: more [file, anchor] pairs that must exist, one for each further collector or purpose.
  // ProductPersonalization: Roman's answers are built from the client's saved data (backend
  // roman-client-context.service.ts: first name, age, sex, goals, injuries, diet, weight, logs,
  // workouts, check-in notes, wearables, consultation and safety answers, coach messages, posts).
  const ROMAN_TURN = ['src/api/romanApi.ts', 'const url = `${env.API_URL}/roman/sessions/${encodeURIComponent(sessionId)}/messages`'];
  const COLLECTED = [
    // Recipes hide the dishes that hold the client's saved allergens (backend loadViewerAllergens).
    ['Health', ['AppFunctionality', 'ProductPersonalization'], 'src/services/health/healthkit/healthKitClient.ts', 'AppleHealthKit.getHeartRateSamples', { also: [ROMAN_TURN, ['src/screens/client/RecipesScreen.tsx', 'profileApi.update({ diet_restrictions: restrictions })']] }],
    ['Fitness', ['AppFunctionality', 'ProductPersonalization'], 'src/services/health/healthkit/healthKitClient.ts', 'AppleHealthKit.getDailyStepCountSamples', { also: [ROMAN_TURN] }],
    ['EmailAddress', ['AppFunctionality'], 'src/services/api.ts', "data: { email: string; password: string; name: string"],
    ['Name', ['AppFunctionality', 'ProductPersonalization'], 'src/services/api.ts', "api.post<RegisterResponse>('/auth/register', body)", { also: [ROMAN_TURN] }],
    ['PhoneNumber', ['AppFunctionality'], 'src/screens/auth/CreateAccountScreen.tsx', 'phone: phone || undefined'],
    ['UserID', ['AppFunctionality', 'Analytics'], 'src/services/sentry.ts', 'Sentry.setUser({ id: user.id })'],
    // The Expo push token (APNs device token + Expo install ID) is kept on the account until sign-out
    // (PATCH /users/me/push-token). PostHog also keeps a device_id that survives sign-out and sends it
    // with the account ID to its flags API, hence Analytics too. A plan renewal offer is sent to that
    // push address, hence DeveloperAdvertising (Apple's "Developer's Advertising or Marketing").
    ['DeviceID', ['AppFunctionality', 'Analytics', 'DeveloperAdvertising'], 'src/services/pushNotifications.ts', 'Notifications.getExpoPushTokenAsync()', { also: [['src/analytics/events.ts', "'plan_renewal'"]] }],
    ['EmailsOrTextMessages', ['AppFunctionality', 'ProductPersonalization'], 'src/api/messagesApi.ts', "api.post('/messages', {", { also: [ROMAN_TURN] }],
    ['PhotosorVideos', ['AppFunctionality'], 'src/api/coachMediaApi.ts', 'uploadAsync(url, file.uri', { also: [['src/api/mealPhotoApi.ts', 'uploadAsync(data.upload_url, uri']] }],
    ['OtherUserContent', ['AppFunctionality', 'ProductPersonalization'], 'src/api/communityWinsApi.ts', "api.post<unknown>('/community/wins'", { also: [ROMAN_TURN] }],
    // Voice notes (community and coach DMs) are stored for playback; declared whether or not the voice flag is on.
    ['AudioData', ['AppFunctionality'], 'src/api/communityVoiceApi.ts', '/voice-notes/upload-url'],
    ['CustomerSupport', ['AppFunctionality'], 'src/services/support/crisp.service.ts', 'export function openSupportChat'],
    ['CrashData', ['AppFunctionality'], 'src/services/sentry.ts', 'enableNative: true'],
    ['PerformanceData', ['AppFunctionality'], 'src/services/sentry.ts', 'tracesSampleRate:'],
    // Sentry release-health sessions, device context and handled-error events (the Sentry Cocoa
    // 8.58.0 pod declares this type too); linked through Sentry.setUser({ id }).
    ['OtherDiagnosticData', ['AppFunctionality'], 'src/services/sentry.ts', 'enableAutoSessionTracking: true', { also: [['src/services/otaUpdateTags.ts', "sentry.captureMessage('OTA emergency launch"]] }],
    // PostHog events (Analytics); lesson completions kept on the account, and the Stripe sheet's own
    // interaction data for fraud checks (StripeCore / StripePaymentSheet 25.11 pods), App Functionality.
    ['ProductInteraction', ['AppFunctionality', 'Analytics'], 'src/lib/analytics.ts', 'getClient()?.capture(event', { also: [['src/services/api.ts', 'api.post(`/lessons/${id}/complete`)'], ['src/hooks/usePackagePurchase.ts', 'sdk.initPaymentSheet({']] }],
    // Food search words are kept as the server's 24 h cache key (food:search:v1:<words>) with no user ID,
    // so collected but not linked. Exercise search (5 min cache) is the same class.
    ['SearchHistory', ['AppFunctionality'], 'src/services/api.ts', '/foods/search?q=', { linked: false }],
    // PostHog works out an approximate location from the IP of each event; no location permission.
    ['CoarseLocation', ['Analytics'], 'src/lib/analytics.ts', '_client = new PostHog(key, {'],
    // Pregnancy or childbirth answer in the consultation (on in production, eas.json).
    ['SensitiveInfo', ['AppFunctionality', 'ProductPersonalization'], 'src/lib/consultation/definitions.ts', 'Are you currently pregnant, or have you given birth in the last 6 months?', { also: [ROMAN_TURN] }],
    // Purchase events also go to PostHog (Analytics), and an ended plan starts the renewal offers.
    ['PurchaseHistory', ['AppFunctionality', 'Analytics', 'DeveloperAdvertising'], 'src/lib/packagePayment.ts', 'export const PAYMENT_INTENT_PATH = "/v1/checkout/payment-intent"', { also: [['src/screens/client/PackageCheckoutScreen.tsx', "track('package_checkout_opened'"], ['src/components/renewal/RenewalHome.tsx', 'plan_renewal']] }],
    // The card is typed into the in-app Stripe sheet and TGP keeps its brand, last four and expiry
    // (coach payout accounts: bank name and last four), so the payment-service exemption does not apply.
    ['PaymentInfo', ['AppFunctionality'], 'src/entitlements/dunning/updateCard.ts', 'setupIntentClientSecret: setup.setup_intent_client_secret'],
    // A coach's payout amounts and status (their income) are kept and shown in Money.
    ['OtherFinancialInfo', ['AppFunctionality'], 'src/api/coachMoneyApi.ts', 'api.get("/coach/connect/payouts"'],
    // Date of birth (age gate, kept on the profile) and biological sex (calorie targets); Apple has
    // no type for either. Roman uses both (age_years, sex).
    ['OtherDataTypes', ['AppFunctionality', 'ProductPersonalization'], 'src/screens/consultation/AgeCheckScreen.tsx', 'profileApi.update({ date_of_birth: dob })', { also: [['src/screens/onboarding/OnboardingResults.tsx', 'sex: quizData.sex || null'], ROMAN_TURN] }],
  ];

  test('collected data types match the code that collects them, linked as declared, never tracking', () => {
    const byType = Object.fromEntries(
      manifest.NSPrivacyCollectedDataTypes.map((t) => [t.NSPrivacyCollectedDataType.replace('NSPrivacyCollectedDataType', ''), t]),
    );
    expect(Object.keys(byType).sort()).toEqual(COLLECTED.map(([type]) => type).sort());
    for (const [type, purposes, file, anchor, { linked = true, also = [] } = {}] of COLLECTED) {
      for (const [f, a] of [[file, anchor], ...also]) expect(fs.readFileSync(path.join(ROOT, f), 'utf8')).toContain(a);
      expect(byType[type].NSPrivacyCollectedDataTypeLinked).toBe(linked);
      expect(byType[type].NSPrivacyCollectedDataTypeTracking).toBe(false);
      expect(byType[type].NSPrivacyCollectedDataTypePurposes).toEqual(
        purposes.map((p) => `NSPrivacyCollectedDataTypePurpose${p}`),
      );
    }
  });

  test.each([undefined, '1'])('the resolved config keeps the manifest (TGP_ANDROID_HEALTH_CONNECT=%s)', (value) => {
    const saved = process.env.TGP_ANDROID_HEALTH_CONNECT;
    if (value === undefined) delete process.env.TGP_ANDROID_HEALTH_CONNECT;
    else process.env.TGP_ANDROID_HEALTH_CONNECT = value;
    try {
      expect(configure().ios.privacyManifests).toEqual(manifest);
    } finally {
      if (saved === undefined) delete process.env.TGP_ANDROID_HEALTH_CONNECT;
      else process.env.TGP_ANDROID_HEALTH_CONNECT = saved;
    }
  });
});
