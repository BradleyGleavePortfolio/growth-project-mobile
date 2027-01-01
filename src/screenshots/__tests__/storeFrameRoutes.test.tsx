/**
 * STORE-CAPTURE-ROUTES-M: every App Store frame's screen reads only routes the screenshot mock answers.
 *
 * scripts/capture-screenshots-web.js fails a frame on any "[screenshot mock] no route" line, so a read the
 * mock lacks (03-workout's GET /exercises/<id> since FIX-928-BW) turns the "Real app store frames" check red.
 * Here each frame in SCREENSHOT_TARGETS opens as the capture opens it: the real ScreenshotNavigator reads
 * tgp://screenshot/<slug>, seeds the demo user (and the workout), and mounts the shipping ClientNavigator or
 * CoachNavigator with the store profile's flags (eas.json production env, as the capture uses). The real
 * services/api instance answers from the real mock adapter. Only the leaf screens no frame opens are shallow
 * (their imports pull native video and camera modules); every frame's own screen, the tab bar, the providers
 * and their hooks run for real, so each read they make reaches the mock.
 *
 * STORE-CAPTURE-2-M: the words those frames draw are read back too, so a number in one picture that another picture
 * contradicts is a red test here (02-roman once gave two numbers that 04-food, the page it points to, does not show).
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Linking, Text } from 'react-native';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';

// The store build's public env, the way the capture driver builds it (profileEnv in capture-screenshots-web.js).
// Set before any app module loads, so featureFlags resolves as it does in the capture.
function profileEnv(name: string): Record<string, string> {
  const profile = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../eas.json'), 'utf8')).build[name];
  return { ...(profile.extends ? profileEnv(profile.extends) : {}), ...profile.env };
}
const STORE_ENV = profileEnv('production');
const prevEnv = { ...process.env };
Object.assign(process.env, STORE_ENV, { EXPO_PUBLIC_SCREENSHOT_MODE: '1' });

// The capture's own day (STORE-CAPTURE-4-M): the demo day's meals and answers belong to that Saturday afternoon.
// The page's clock stands still there too; only the date is set, every timer is real.
jest.useFakeTimers({ now: new Date('2026-05-02T17:00:00'), doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'hrtime', 'performance'] });

// The SDK starts a cleanup interval when it loads, which keeps Jest from exiting; no DSN is set, so nothing reports.
jest.mock('@sentry/react-native', () => ({
  init: jest.fn(), wrap: <T,>(c: T): T => c, setUser: jest.fn(), captureException: jest.fn(), captureMessage: jest.fn(),
  setTag: jest.fn(), setTags: jest.fn(), setContext: jest.fn(), addBreadcrumb: jest.fn(),
  withScope: (fn: (scope: Record<string, jest.Mock>) => void) => fn({ setExtra: jest.fn(), setTag: jest.fn(), setContext: jest.fn(), setLevel: jest.fn() }),
}));
// The capture's Metro build swaps the phone's database and these two for capture-only stand-ins (metro.config.js); so does this test.
jest.mock('expo-sqlite', () => require('../expoSqliteStub.web.js'));
jest.mock('../../services/realtime', () => require('../realtimeStub'));
jest.mock('../../api/communityRealtime', () => require('../realtimeStub'));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
// The capture's browser has the video part, so the workout asks for the clip of the exercise in front (LINE-ON-M). No clip has a link here: nothing plays.
jest.mock('expo-video', () => ({}));
// LogScreen's photo helper reads this enum at import; the picker is never opened in a frame.
jest.mock('expo-image-picker', () => ({
  UIImagePickerPreferredAssetRepresentationMode: { Automatic: 'automatic', Compatible: 'compatible', Current: 'current' },
  requestCameraPermissionsAsync: jest.fn(), requestMediaLibraryPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(), launchImageLibraryAsync: jest.fn(),
}));

/** Each frame's own screen module, as the navigators import it (relative to src/navigation). */
const FRAME_SCREENS: Record<string, string> = {
  '01-home': '../screens/client/HomeScreen',
  '02-roman': '../screens/roman/RomanChatScreen',
  '03-workout': '../screens/client/ActiveWorkoutScreen',
  '04-food': '../screens/client/LogScreen',
  '05-messages': '../screens/client/MessagesScreen',
  '06-coach-overview': '../screens/coach/command-center/CommandCenterScreen',
  '07-shopping': '../screens/client/ShopTabs',
  '08-recipe': '../screens/client/RecipeDetailScreen',
  '09-book': '../screens/coach/session/CoachBookScreen',
  '10-program': './ProgramsStackNavigator', // its own pages are real too
};
// The coach navigator renders inside this host (it lays its overlay over every coach tab), so it is real too. So is the
// Clients tab's first page: it mounts with the app behind the coach frame (lazy: false) and makes its own reads.
const KEEP = new Set([...Object.values(FRAME_SCREENS), '../screens/coach/ed/FirstPaymentWowHost', '../screens/coach/ClientsListScreen']);

// Shallow every other leaf screen and sub-navigator the two navigators import; keep the routers and the
// frames' screens real (the pattern of navigation/__tests__/clientTabLabels.test.tsx).
const shallow: string[] = [];
for (const nav of ['ClientNavigator.tsx', 'CoachNavigator.tsx']) {
  const source = fs.readFileSync(path.join(__dirname, '../../navigation', nav), 'utf8');
  for (const m of source.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+|\.\/[A-Za-z]*Navigator)'/gm)) {
    const modulePath = m[1];
    if (KEEP.has(modulePath) || shallow.includes(modulePath)) continue;
    shallow.push(modulePath);
    const fromHere = modulePath.startsWith('./') ? `../../navigation/${modulePath.slice(2)}` : `../${modulePath}`;
    jest.doMock(fromHere, () => ({ __esModule: true, default: function Shallow() { return <Text>{modulePath}</Text>; } }));
  }
}

const MISS = '[screenshot mock] no route'; // mockAdapter.ts's loud miss
const warnings: string[] = [];
const errors: string[] = [];
let warnSpy: jest.SpyInstance;
let errorSpy: jest.SpyInstance;
beforeAll(() => {
  warnSpy = jest.spyOn(console, 'warn').mockImplementation((...args: unknown[]) => { warnings.push(args.map(String).join(' ')); });
  errorSpy = jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => { errors.push(args.map(String).join(' ')); });
  require('../mockAdapter').installAxiosMockAdapter();
});
afterAll(() => {
  jest.useRealTimers();
  warnSpy.mockRestore();
  errorSpy.mockRestore();
  for (const key of Object.keys(process.env)) if (!(key in prevEnv)) delete process.env[key];
  Object.assign(process.env, prevEnv);
});

/** Holds what the frame threw, so a failure names it instead of a missing text. */
class Catch extends React.Component<{ children: React.ReactNode; onError: (e: Error) => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: Error) { this.props.onError(e); }
  render() { return this.state.failed ? null : this.props.children; }
}

// App.tsx's own query client (its retry and cache rules), which the EntitlementProvider also reads directly.
const { queryClient, settleAndClearQueryCache } = require('../../services/queryClient') as typeof import('../../services/queryClient');
let view: { unmount: () => void } | undefined;
let urlSpy: jest.SpyInstance | undefined;
async function closeFrame(): Promise<void> {
  view?.unmount();
  view = undefined;
  await settleAndClearQueryCache(queryClient);
  urlSpy?.mockRestore();
}
// Even when a frame fails, its screen unmounts (the workout's clock interval stops) and the cache empties.
afterEach(closeFrame);

const { SCREENSHOT_TARGETS } = require('../screens') as typeof import('../screens');

/** Opens one frame as the capture opens it, waits for the texts the capture waits for, and lets it settle. */
async function openFrame(target: (typeof SCREENSHOT_TARGETS)[number]): Promise<Error[]> {
  warnings.length = 0;
  errors.length = 0;
  const thrown: Error[] = [];
  urlSpy = jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(`tgp://screenshot/${target.slug}`);
  const { ScreenshotNavigator } = require('../ScreenshotNavigator') as typeof import('../ScreenshotNavigator');
  const { ThemeProvider } = require('../../theme/ThemeProvider') as typeof import('../../theme/ThemeProvider');
  view = await render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <Catch onError={(e) => thrown.push(e)}><ScreenshotNavigator /></Catch>
      </ThemeProvider>
    </QueryClientProvider>,
  );
  // The capture waits for the frame's ready text, then lets it settle before it checks the console.
  const ready = new RegExp([target.readyText, target.readyTextSwitchOn].filter(Boolean).join('|'));
  expect((await screen.findAllByText(ready, {}, { timeout: 15000 })).length).toBeGreaterThan(0);
  for (const text of target.alsoReadyText ?? []) {
    expect((await screen.findAllByText(new RegExp(text), {}, { timeout: 15000 })).length).toBeGreaterThan(0);
  }
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1500)); });
  return thrown;
}

/** Each frame's words in the order it draws them, kept from the case that drew it (drawn here when none has). */
const drawn: Record<string, string> = {};
function readWords(): string {
  const out: string[] = [];
  const walk = (node: unknown) => {
    if (typeof node === 'string') out.push(node);
    else if (Array.isArray(node)) node.forEach(walk);
    else walk((node as { children?: unknown[] | null } | null)?.children ?? []);
  };
  walk(screen.toJSON());
  return out.join(' ').replace(/\p{Co}/gu, ' ').replace(/\s+/g, ' '); // \p{Co}: an icon font's own letters
}
async function wordsOf(slug: string): Promise<string> {
  if (drawn[slug] === undefined) {
    await openFrame(SCREENSHOT_TARGETS.find((t) => t.slug === slug)!);
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 15000 });
    drawn[slug] = readWords();
    await closeFrame();
  }
  return drawn[slug];
}

/** The numbers `pattern` picks out of a frame's words; words without them fail by name. */
function numbersIn(words: string, pattern: RegExp): number[] {
  const found = words.match(pattern);
  if (!found) throw new Error(`No ${pattern} in: ${words.slice(0, 700)}`);
  return found.slice(1).map((v) => Number(v.replace(/,/g, '')));
}

describe('App Store frames in screenshot mode', () => {
  it('every frame in SCREENSHOT_TARGETS has its screen listed here, and the rest are shallow', () => {
    expect(Object.keys(FRAME_SCREENS).sort()).toEqual(SCREENSHOT_TARGETS.map((t) => t.slug).sort());
    expect(shallow.length).toBeGreaterThan(50);
  });

  it.each(SCREENSHOT_TARGETS.map((t) => [t.slug, t] as const))(
    '%s reads only routes the screenshot mock answers',
    async (slug, target) => {
      const thrown = await openFrame(target);
      expect(warnings.filter((w) => w.includes(MISS))).toEqual([]);
      // Then every read the frame started has answered (a read that starts after another answers is checked too).
      await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 15000 });
      expect(warnings.filter((w) => w.includes(MISS))).toEqual([]);
      expect(thrown).toEqual([]);
      // The capture also fails a frame on any console error.
      expect(errors).toEqual([]);
      drawn[slug] = readWords();
    },
    60000,
  );

  it('01-home, 02-roman and 04-food agree: what is left today, and the dinner on the plan', async () => {
    const [home, roman, food] = [await wordsOf('01-home'), await wordsOf('02-roman'), await wordsOf('04-food')];
    const [kcalLeft, eaten, target] = numbersIn(home, /([\d,]+) kcal left Calories ([\d,]+) of ([\d,]+)/);
    const [proteinLeft, protein, proteinTarget] = numbersIn(home, /(\d+) g left Protein (\d+) of (\d+) g/);
    expect([eaten + kcalLeft, protein + proteinLeft]).toEqual([target, proteinTarget]);

    const left = numbersIn(food, /([\d,]+) kcal and (\d+) g protein left\./);
    expect(left).toEqual([kcalLeft, proteinLeft]);
    // The answer sends the reader to the top of the food log, so that is where the line is.
    expect(food.indexOf('protein left.')).toBeLessThan(food.indexOf('BREAKFAST'));

    expect(roman).toContain('What do I have left today?');
    expect(numbersIn(roman, /([\d,]+) kcal and (\d+) g of protein\. It is at the top of your food log\./)).toEqual(left);
    expect(numbersIn(roman, /Dinner on your plan is ([\d,]+) kcal\./)).toEqual(numbersIn(food, /UP NEXT, DINNER ([\d,]+) KCAL/));
  }, 180000);

  it("01-home counts today's workout, the one 03-workout opens, exercise by exercise", async () => {
    const { DEMO_WORKOUT_PARAMS } = require('../fixtures') as typeof import('../fixtures');
    const home = await wordsOf('01-home');
    expect(home).toContain(`0 of ${JSON.parse(DEMO_WORKOUT_PARAMS.exercises).length} done Movements`);
    expect(home).toContain(`Start ${DEMO_WORKOUT_PARAMS.routineName}`);
  }, 60000);

  it('01-home draws two of the three habits done', async () => {
    expect(await wordsOf('01-home')).toContain('Habits 2 of 3 Hydrate and Walk after lunch done. Lights out by 10:30 open.');
  }, 60000);

  it('06-coach-overview draws the win, the unread 1 on the Messages tab, and what the demo coach earned', async () => {
    const coach = await wordsOf('06-coach-overview');
    expect(coach).toContain('1 win this week');
    expect(coach).toContain('Calendar 1 Messages');
    expect(numbersIn(coach, /Earnings \u00B7 this month \$([\d,]+)/)).toEqual([2850]);
  }, 60000);

  it('07-shopping stands on the planned week and has food bought and food to get', async () => {
    const list = await wordsOf('07-shopping');
    const [left] = numbersIn(list, /Shopping (\d+)/);
    expect(left).toBe(5);
    expect(list).toMatch(/Checked \( ?5/);
    expect(list).toMatch(/From \d+ days of your plan/);
    expect(list).toContain('Salmon, sweet potato, asparagus on');
  }, 60000);

  // The owner's word for the store pictures: no company in them. 01 names the phone's own health app, each store its own.
  it('names no company on the new pages', async () => {
    for (const slug of ['07-shopping', '08-recipe', '09-book', '10-program']) {
      expect(await wordsOf(slug)).not.toMatch(/Apple|Google|Samsung|Stripe|Chipotle|Subway|Zoom|Instagram/i);
    }
  }, 180000);
});
