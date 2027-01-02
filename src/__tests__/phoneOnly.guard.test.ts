/**
 * PHONE-ONLY: names that Node, a browser and the type check know, and a phone does not, or that say something else there.
 * Every other test runs in Node, so all of them stay green while the page falls over on a phone. Tried on January 2, 2027 in
 * Hermes 250829098.0.10, and read in React Native 0.85.3 and expo 56.0.12. A name that a later version brings may leave this list.
 * Not here because the phone has them: AbortSignal.timeout and .any, structuredClone, URL, TextDecoder (expo/src/winter),
 * atob, TextEncoder, Array.at, findLast, toReversed, Object.fromEntries, Promise.allSettled, \p{L} in a pattern.
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '..');

/** What is wrong and what to take instead, the pattern, and a line that it must find. */
const NAMES: [string, RegExp, string][] = [
  ['Hermes has no toSorted: [...list].sort()', /\.toSorted\(/, 'list.toSorted()'],
  ['Hermes has no groupBy: a Map and a loop', /\b(Object|Map)\.groupBy\b/, 'Object.groupBy(rows, of)'],
  ['Hermes has no Promise.withResolvers or Promise.try: new Promise()', /\bPromise\.(withResolvers|try)\b/, 'Promise.withResolvers()'],
  ['Hermes has no Array.fromAsync', /\bArray\.fromAsync\b/, 'Array.fromAsync(pages)'],
  ['Hermes has none of these', /\b(FinalizationRegistry|SharedArrayBuffer|Atomics|Temporal)\b|\b(RegExp\.escape|Math\.sumPrecise|Symbol\.(asyncD|d)ispose)\b|\.getOrInsert(Computed)?\(/, 'new FinalizationRegistry(gone)'],
  ['Hermes reads a date as 2026-01-02 or 2026-01-02T10:00:00Z, any other way is Invalid Date: typedDateToIso', /\b(new Date|Date\.parse)\(['"`](\d{1,4}\/|[A-Z][a-z]{2,8} \d)/, "new Date('Jan 2, 2026')"],
  ['Hermes has no iterator helpers: [...map.values()].map()', /\.(values|keys|entries)\(\)\s*\.(map|filter|toArray|take|drop|flatMap|some|every|find|reduce|forEach)\(/, 'byId.values().map(nameOf)'],
  ['Hermes has Intl.DateTimeFormat, NumberFormat and Collator only: write the words by hand', /\bIntl\.(PluralRules|RelativeTimeFormat|ListFormat|DisplayNames|Segmenter|DurationFormat|supportedValuesOf)\b|\.formatRange(ToParts)?\(/, "new Intl.RelativeTimeFormat('en')"],
  ['a phone has no page and no browser store: src/storage', /\b(localStorage|sessionStorage|indexedDB|BroadcastChannel|MessageChannel|EventSource)\b|\bdocument\.\w+\(|\bwindow\.(addEventListener|location|matchMedia)\b/, "localStorage.getItem('x')"],
  ['a phone has no such navigator', /\bnavigator\.(clipboard|onLine|userAgent|geolocation|share|language)\b/, 'navigator.onLine'],
  ['a phone has getRandomValues only: expo-crypto', /\bcrypto\??\.(subtle|randomUUID)\b/, 'crypto.randomUUID()'],
  ['a phone has no Buffer', /\bBuffer\.\w+\(/, "Buffer.from('a')"],
  ['a Blob of raw bytes throws on a phone, and expo\'s fetch makes its blob() that way: File of expo-file-system', /\bnew Blob\(|\.blob\(\)|\bcreateObjectURL\b/, 'await res.blob()'],
  ['the signals of a phone have neither', /\.throwIfAborted\(|\bsignal\??\.reason\b/, 'signal.throwIfAborted()'],
  ['en-CA is month first with the locale data of some phones: bucketDateLocal', /['"]en-CA['"]/, "new Intl.DateTimeFormat('en-CA')"],
];

/** Names that are right in these files only. Before a file is added here: read why, and see the page on an iPhone and on Android. */
const ONLY_IN: [string, RegExp, string[]][] = [
  // These read it again with getStringAsync.
  ['a store of src/storage/mmkv.ts answers undefined to getString on every phone', /\b(prefs|cache|secure)Storage\.getString\(/, [
    'components/community/space-chat/SpaceChatComposer.tsx', 'lib/chatDrafts.ts', 'lib/userCache.ts', 'screens/client/MessagesScreen.tsx',
    'services/support/crisp.service.ts', 'store/blockedUsersStore.ts',
  ]],
  // These read numbers and AM or PM of a whole date or clock. An iPhone finds no weekday or month that stands alone, and cuts "GMT+1".
  ['an iPhone names the parts of formatToParts another way', /\.formatToParts\(/, [
    'calendar/calendarTime.ts', 'screens/coach/calendar/hoursWeek.ts', 'screens/coach/calendar/requestWords.ts',
  ]],
];

const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const at = path.join(dir, e.name);
  // The screenshots and the helpers of the tests are in no build that a person gets.
  if (e.isDirectory()) return ['__tests__', 'screenshots', 'testSupport'].includes(e.name) ? [] : files(at);
  return /\.[jt]sx?$/.test(e.name) && !/\.(test|d)\.[jt]sx?$/.test(e.name) ? [at] : [];
});
const code = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
const app = [...files(ROOT), path.join(ROOT, '../App.tsx'), path.join(ROOT, '../index.ts')]
  .map((file) => ({ name: path.relative(ROOT, file), text: code(fs.readFileSync(file, 'utf8')) }));

it('reads the app', () => expect(app.length).toBeGreaterThan(1000));

it.each(NAMES)('%s', (_why, name, line) => {
  expect(line).toMatch(name);
  expect(app.filter((f) => name.test(f.text)).map((f) => f.name)).toEqual([]);
});

it.each(ONLY_IN)('%s', (_why, name, known) => {
  const found = app.filter((f) => name.test(f.text)).map((f) => f.name);
  expect(found.length).toBeGreaterThan(0);
  expect(found.filter((file) => !known.includes(file))).toEqual([]);
});
