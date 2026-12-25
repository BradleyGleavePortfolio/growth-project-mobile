/**
 * LO round 1 on CRISIS-LINE-CALL-M: does a finger on the drawn number open that number on a phone?
 * jest and a browser hand a press straight to the link. A phone looks up the letter under the finger first, and
 * react-native 0.85.3 does that without the Text's own padding and border: the words are drawn at the content frame's
 * origin (RCTTextLayoutManager.mm, drawGlyphsForGlyphRange atPoint:frame.origin), the letter is looked up at the bare
 * point (characterIndexForPoint:point). Android's ReactTextView.reactTagForTouch does the same. So inside a Text that has
 * padding the place that can be pressed lies above and left of the words. `under` is that lookup, for the app's Inter.
 * No call is made: Linking.openURL is replaced.
 */
import React from 'react';
import { readFileSync } from 'fs';
import * as path from 'path';
import { AccessibilityInfo, Alert, Linking, StyleSheet } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { drawnText } from '../testSupport/crisisCall';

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
jest.mock('../components/ai/useOpenSupport', () => ({ useOpenSupport: () => null }));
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

import { FormerCoachSheet } from '../components/community/FormerCoach';
import SafetyMenu from '../components/community/SafetyMenu';
import JoinCoachState from '../components/coachless/JoinCoachState';
import { ReportMessageSheet } from '../components/messaging/ReportMessageSheet';
import ClientPathCopilotScreen from '../screens/client/ClientPathCopilotScreen';
import MessagesInboxScreen from '../screens/client/MessagesInboxScreen';
import CommunitySafetyScreen from '../screens/community/CommunitySafetyScreen';
import { communitySafetyApi, COMMUNITY_GUIDELINES } from '../api/communitySafetyApi';
import { clearUserCache, setUserCache } from '../lib/userCache';

type View = Awaited<ReturnType<typeof render>>;
type Part = ReturnType<View['getByTestId']>;
const draw = (page: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}>{page}</QueryClientProvider>);
const press = (part: Part) => act(async () => { await fireEvent.press(part); });
const noop = () => undefined;
const GUIDE = COMMUNITY_GUIDELINES[COMMUNITY_GUIDELINES.length - 1];

/** Each place, how wide its Text is on a phone 390 points wide, and the part that says the line. */
const PLACES: [place: string, wide: number, open: () => Promise<Part>][] = [
  ['Your path without a coach', 342, async () => (await draw(<ClientPathCopilotScreen />)).getByTestId('copilot-coach-lock-crisis')],
  ['Community safety', 324, async () => (await draw(<CommunitySafetyScreen />)).findByText(GUIDE)],
  ['Roman without a coach', 342, async () => (await draw(<JoinCoachState title="Roman" body="Words" roman />)).getByTestId('join-coach-state-crisis')],
  ['Messages without a coach', 306, async () => (await draw(<MessagesInboxScreen navigation={{ navigate: noop } as never} />)).getByTestId('inbox-crisis')],
  ['the community report sheet', 350, async () => {
    const v = await draw(<SafetyMenu targetType="post" targetId="p-1" authorUserId="other-1" authorName="Sam" viewerUserId="me-1" testID="sm" />);
    await press(v.getByTestId('sm'));
    await press(v.getByTestId('sm-report'));
    return v.getByTestId('sm-emergency');
  }],
  ['the former coach\'s sheet', 346, async () => {
    const v = await draw(<FormerCoachSheet visible name="Maya" coachId="c-1" reportMessageId="m-1" onClose={noop} onBlocked={noop} />);
    await press(v.getByTestId('former-sheet-report'));
    return v.getByText(GUIDE);
  }],
  ['the report sheet of Roman\'s chat', 350, async () => {
    const v = await draw(<ReportMessageSheet visible look="roman" messagePreview="Words" onSubmit={async () => undefined} onClose={noop} />);
    await press(v.getByLabelText('Violence or threats'));
    return v.getByTestId('report-emergency-note');
  }],
];

/** Inter Regular's letter widths, for a size of 2048 (Inter_400Regular.ttf, hmtx). */
const WIDE: Record<number, string> = {
  576: ' ', 1319: '&', 590: ',.', 833: '1', 1267: '8', 1270: '9', 1496: 'C', 550: 'I', 1158: 'L', 1318: 'R', 1314: 'S', 1322: 'T', 1150: 'a',
  1170: 'c', 1254: 'dp', 1194: 'e', 758: 'f', 1256: 'g', 1211: 'hu', 496: 'il', 1794: 'm', 1210: 'n', 1228: 'o', 771: 'r', 1081: 's', 670: 't', 1118: 'x', 1151: 'y',
};
const letterWide = (c: string) => Number(Object.keys(WIDE).find((w) => WIDE[Number(w)].includes(c)) ?? NaN) / 2048;

/** react-native's lookup as installed: with no word of the frame's origin, padding and border are not taken off the point. */
const native = readFileSync(path.join(path.dirname(require.resolve('react-native/package.json')), 'ReactCommon/react/renderer/textlayoutmanager/platform/ios/react/renderer/textlayoutmanager/RCTTextLayoutManager.mm'), 'utf8');
const lookup = native.slice(native.indexOf('getEventEmitterWithAttributeString'), native.indexOf('getRectWithAttributedString'));
const takesInsetsOff = /frame\.origin/.test(lookup);

const inset = (style: Record<string, number | undefined>, side: 'Left' | 'Right' | 'Top' | 'Bottom') => {
  const axis = side === 'Left' || side === 'Right' ? 'paddingHorizontal' : 'paddingVertical';
  return (style[`padding${side}`] ?? style[axis] ?? style.padding ?? 0) + (style[`border${side}Width`] ?? style.borderWidth ?? 0);
};

/** What the phone finds under a finger in the middle of `digits` (their nth time in the line): the link's words, or null. */
function under(line: Part, wide: number, digits: string): Part | null {
  const text = drawnText(line);
  const style = StyleSheet.flatten(line.props.style) as Record<string, number>;
  const [left, top] = [inset(style, 'Left'), inset(style, 'Top')];
  const room = wide - left - inset(style, 'Right');
  const width = (s: string) => [...s].reduce((sum, c) => sum + letterWide(c) * style.fontSize, 0);
  const rows: { from: number; to: number }[] = [];
  for (const m of text.matchAll(/\S+\s*/g)) {
    const row = rows[rows.length - 1];
    if (row && width(text.slice(row.from, m.index + m[0].trimEnd().length)) <= room) row.to = m.index + m[0].length;
    else rows.push({ from: m.index, to: m.index + m[0].length });
  }
  const at = text.lastIndexOf(digits);
  const n = rows.findIndex((r) => at >= r.from && at < r.to);
  // Where the eye sees the middle of the digits, from the corner of the Text.
  const x = left + width(text.slice(rows[n].from, at)) + width(digits) / 2;
  const y = top + (n + 0.5) * style.lineHeight;
  // Where the phone looks for a letter.
  const [px, py] = takesInsetsOff ? [x - left, y - top] : [x, y];
  const row = rows[Math.min(rows.length - 1, Math.floor(py / style.lineHeight))];
  let index = row.from;
  while (index < row.to - 1 && width(text.slice(row.from, index + 1)) < px) index += 1;
  let from = 0;
  for (const child of line.children) {
    const words = typeof child === 'string' ? child : drawnText(child as Part);
    if (index < from + words.length) return typeof child === 'string' ? null : (child as Part);
    from += words.length;
  }
  return null;
}

let openURL: jest.SpyInstance;
let alert: jest.SpyInstance;
let now = Date.now();
beforeEach(async () => {
  now += 60_000; // past the guard against a quick second tap
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  openURL = jest.spyOn(Linking, 'openURL').mockReset().mockResolvedValue(true);
  alert = jest.spyOn(Alert, 'alert').mockReset().mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(communitySafetyApi, 'getSafetyInfo').mockRejectedValue(new Error('offline'));
  jest.spyOn(communitySafetyApi, 'listBlocks').mockResolvedValue([]);
  jest.spyOn(communitySafetyApi, 'listNotices').mockResolvedValue({ notices: [], unread_count: 0 });
  await setUserCache({ id: 'me-1', email: 'me@example.test', firstName: 'Dana', role: 'student' } as never);
});
afterEach(async () => {
  jest.restoreAllMocks();
  await clearUserCache();
});

describe.each(PLACES)('%s, a phone 390 points wide, normal text', (_place, wide, open) => {
  it('a finger in the middle of 911 opens tel:911', async () => {
    const link = under(await open(), wide, '911');
    alert.mockClear();
    if (link) await press(link);
    expect({ opened: openURL.mock.calls.map(([url]) => url), asked: alert.mock.calls.map(([, , b]) => (b as { text: string }[]).map((x) => x.text)) })
      .toEqual({ opened: ['tel:911'], asked: [] });
  });

  it('a finger in the middle of 988 asks Call 988 or Text 988', async () => {
    const link = under(await open(), wide, '988');
    alert.mockClear();
    if (link) await press(link);
    expect({ opened: openURL.mock.calls.map(([url]) => url), asked: alert.mock.calls.map(([, , b]) => (b as { text: string }[]).map((x) => x.text)) })
      .toEqual({ opened: [], asked: [['Call 988', 'Text 988', 'Cancel']] });
  });
});

it('no Text that holds a number to press has padding or a border of its own', async () => {
  const own: string[] = [];
  for (const [place, , open] of PLACES) {
    const line = await open();
    expect(within(line).getAllByRole('link')).toHaveLength(2);
    const style = StyleSheet.flatten(line.props.style) as Record<string, number>;
    const [left, top] = [inset(style, 'Left'), inset(style, 'Top')];
    if (left || top) own.push(`${place}: ${left} left, ${top} top`);
  }
  expect(takesInsetsOff ? [] : own).toEqual([]);
});
