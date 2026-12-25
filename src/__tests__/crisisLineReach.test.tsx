/**
 * LS round 2 on CRISIS-LINE-CALL-M: does something beside the line take the finger that was meant for a number?
 * A phone asks the parts of a page from the last one drawn back to the first, and each answers for its own box and for
 * its hitSlop round it (RCTViewComponentView.mm betterHitTest and pointInside; Android TouchTargetHelper.kt). So a link
 * that stands right under the crisis line, with a hitSlop of 8, takes the lowest 8 points of the line's last row.
 * Two of the eleven places have such a link, and both are measured here; crisisLineCall.test.tsx asks all eleven, so a link
 * like that beside the line in another place turns red there.
 * The page is laid out by the phone's own engine with the app's own letters. No call is made: Linking.openURL is replaced.
 */
import React from 'react';
import { AccessibilityInfo, Alert, Linking, StyleSheet } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { drawnText } from '../testSupport/crisisCall';
import { buildPhoneLayout, phoneLayout, removePhoneLayout, type Frame, type Part as Box } from '../testSupport/phoneLayout';

const mockSupport = jest.fn();
jest.mock('../components/ai/useOpenSupport', () => ({ useOpenSupport: () => mockSupport }));
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { post: jest.fn(async () => { throw new Error('offline'); }), get: jest.fn(async () => { throw new Error('offline'); }), delete: jest.fn() },
}));
jest.mock('../storage/mmkv', () => {
  const store = { getString: () => undefined, getStringAsync: async () => undefined, getAllKeys: async () => [], set: async () => undefined, delete: async () => undefined };
  return { ...jest.requireActual('../storage/mmkv'), cacheStorage: store, prefsStorage: store };
});
jest.mock('../services/secureStorage', () => ({ secureStorage: { getItem: jest.fn(async () => 'test-token') } }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../lib/analytics', () => ({ ...jest.requireActual('../lib/analytics'), track: jest.fn(), capture: jest.fn() }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => jest.requireActual('../lib/userCache').readUserCacheSync() }));
jest.mock('../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [] }) }));
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, clientPathCopilot: true, romanChat: true } };
});
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), isFocused: () => true }),
  useRoute: () => ({ params: {} }),
  useFocusEffect: () => undefined,
}));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import JoinCoachState from '../components/coachless/JoinCoachState';
import ClientPathCopilotScreen from '../screens/client/ClientPathCopilotScreen';
import { clearUserCache, setUserCache } from '../lib/userCache';

type View = Awaited<ReturnType<typeof render>>;
type Part = ReturnType<View['getByTestId']>;
const PLACES: [place: string, id: string, page: React.ReactElement][] = [
  ['Your path without a coach', 'copilot-coach-lock', <ClientPathCopilotScreen key="path" />],
  ['Roman without a coach', 'join-coach-state', <JoinCoachState key="roman" title="Roman" body="Words" roman />],
];
const SIZES = [360, 390, 440].flatMap((width) => [1, 1.3, 2, 3.1].map((textSize) => [width, textSize] as const));

let now = Date.now();
let alert: jest.SpyInstance;
let openURL: jest.SpyInstance;
beforeAll(buildPhoneLayout, 300000);
afterAll(removePhoneLayout);
beforeEach(async () => {
  now += 60_000;
  mockSupport.mockReset();
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  openURL = jest.spyOn(Linking, 'openURL').mockReset().mockResolvedValue(true);
  alert = jest.spyOn(Alert, 'alert').mockReset().mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  await setUserCache({ id: 'me-1', email: 'me@example.test', firstName: 'Dana', role: 'student' } as never);
});
afterEach(async () => {
  jest.restoreAllMocks();
  await clearUserCache();
});

/** Where the last row of the line has the phrase for 988 or its end, and what the link under the line reaches of it. */
function lastRow(v: View, id: string, width: number, textSize: number) {
  const line = v.getByTestId(`${id}-crisis`);
  const support = v.getByTestId(`${id}-support`);
  const frames = phoneLayout(v.getByTestId(`${id}-scroll`) as unknown as Box, textSize, undefined, { width, height: 700 });
  const [at, under] = [line, support].map((part) => frames.get(part) as Frame);
  const style = StyleSheet.flatten(line.props.style) as { lineHeight: number };
  const wide = (words: string) => {
    const text = { type: 'Text', props: { style }, children: [words] };
    return words ? (phoneLayout(text, textSize).get(text) as Frame).needs as number : 0;
  };
  const text = drawnText(line);
  let from = 0;
  for (const m of text.matchAll(/\S+/g)) if (m.index > from && wide(text.slice(from, m.index + m[0].length)) > at.width + 0.01) from = m.index;
  const start = Math.max(from, text.lastIndexOf('call or text 988'));
  const high = style.lineHeight * textSize;
  const words = { left: at.x + wide(text.slice(from, start)), right: at.x + wide(text.slice(from, text.length - 1)), top: at.y + at.height - high, bottom: at.y + at.height };
  const slop = Number(support.props.hitSlop ?? 0);
  const reach = { left: under.x - slop, right: under.x + under.width + slop, top: under.y - slop, bottom: under.y + under.height + slop };
  const covered = Math.max(0, Math.min(words.right, reach.right) - Math.max(words.left, reach.left)) > 0 ? Math.max(0, words.bottom - reach.top) : 0;
  return { line, support, words, reach, covered: Math.round(covered * 10) / 10, seen: text.slice(start, -1) };
}

describe.each(PLACES)('%s', (_place, id, page) => {
  const draw = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}>{page}</QueryClientProvider>);

  it('nothing beside the line reaches over the words for 988', async () => {
    const v = await draw();
    const taken = SIZES.map(([width, textSize]) => ({ width, textSize, ...lastRow(v, id, width, textSize) }))
      .filter(({ covered }) => covered > 0).map(({ width, textSize, seen, covered }) => `${width} wide, text ${textSize}: the lowest ${covered} points of "${seen}"`);
    expect(taken).toEqual([]);
  });

  it('a finger on the lower part of 988, a phone 390 points wide, normal text: Call 988 or Text 988, not another page', async () => {
    const v = await draw();
    const { line, support, words, reach } = lastRow(v, id, 390, 1);
    const finger = { x: words.right - 13, y: words.top + (words.bottom - words.top) * 0.7 }; // the middle of the digits, at their feet
    const taken = finger.x >= reach.left && finger.x < reach.right && finger.y >= reach.top && finger.y < reach.bottom;
    const links = within(line).getAllByRole('link');
    await act(async () => { await fireEvent.press(taken ? support : links[1]); });
    expect({ support: mockSupport.mock.calls.length, asked: alert.mock.calls.map(([, , b]) => (b as { text: string }[]).map((x) => x.text)), opened: openURL.mock.calls })
      .toEqual({ support: 0, asked: [['Call 988', 'Text 988', 'Cancel']], opened: [] });
  });
});
