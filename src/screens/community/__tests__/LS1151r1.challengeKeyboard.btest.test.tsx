/**
 * LS-1151-r1 B1: on an iPhone the note box of one challenge sits on the keyboard, not under it.
 *
 * React Native's own keyboard view on iPhone (Libraries/Components/Keyboard/KeyboardAvoidingView.js, _relativeKeyboardHeight:
 * `frame.y + frame.height - keyboardY`) reads its place from onLayout, and that `y` is counted from its PARENT. So whatever
 * sits above that parent is not counted (ScreenArea.tsx says the same of the offline band). On main the parent is the page
 * itself, so the strip at the top and the bar are in `y`. Here the parent is the View that CommunityPage draws under the bar,
 * so `y` is 0 and the page lifts too little by exactly the strip and the bar.
 *
 * keyboardPages.test.tsx cannot see it: it tells every parent `y: 0` and the whole phone's height. This test gives the
 * keyboard view the place the phone gives it: the heights of what stands above it, added up from the drawn styles.
 * Real: the page, CommunityPage, the bar, React Native's keyboard view. Stood in: the reads, icons, the signed-in person.
 */
import React from 'react';
import { readFileSync } from 'fs';
import { DeviceEventEmitter, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, isFeatureEnabled: () => true, featureFlags: { ...actual.featureFlags, communityChallenges: true } };
});
const mockNavigation = {
  navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), addListener: () => () => undefined, isFocused: () => true,
  getState: () => ({ index: 1, routes: [{ name: 'CommunityTab' }, { name: 'CommunityChallengeDetail' }] }),
};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation, useRoute: () => ({ params: { challengeId: 'ch-1' } }), useIsFocused: () => true,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
const mockUser = { id: 'client-1', role: 'student', name: 'Jo Lee', firstName: 'Jo', coach_id: 'coach-1', profile: {} };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: {} })), post: jest.fn(async () => ({ data: {} })), delete: jest.fn() } }));
jest.mock('../../../api/communityChallengesApi', () => ({
  communityChallengesApi: {
    getChallenge: jest.fn(async () => ({
      challenge: { id: 'ch-1', workspace_id: 'ws', cohort_id: 'co', created_by_user_id: 'coach-1', title: 'March steps', description: 'Walk.', status: 'active', starts_at: null,
        ends_at: null, metric_key: 'steps', target_value: 1000, unit: 'steps', leaderboard_enabled: false, created_at: '2026-03-01T00:00:00Z', updated_at: '2026-03-01T00:00:00Z', archived: false },
      participation: null,
    })),
    listComments: jest.fn(async () => ({ comments: [], next_cursor: null })),
  },
  CHALLENGE_COMMENTS_PAGE_LIMIT: 20, CHALLENGE_LEADERBOARD_PAGE_LIMIT: 20,
}));

import CommunityChallengeDetailScreen from '../CommunityChallengeDetailScreen';

type Node = { type: string; parent: Node | null; props: Record<string, unknown>; children: (Node | string)[] };
type Css = Record<string, number | string | undefined>;
const css = (n: Node): Css => (StyleSheet.flatten(n.props.style as never) ?? {}) as Css;
const pad = (s: Css, side: 'Top' | 'Bottom'): number => Number(s[`padding${side}`] ?? s.paddingVertical ?? s.padding ?? 0);
const kids = (n: Node): Node[] => n.children.filter((c): c is Node => typeof c !== 'string');

/** A phone's height, its top strip and what stands under the page (the tab bar with the home bar): iPhone 14. */
interface Phone { height: number; strip: number; under: number; keyboard: number }
const PHONES: [string, Phone][] = [
  ['an iPhone 14, 390 by 844', { height: 844, strip: 47, under: 83, keyboard: 336 }],
  ['an iPhone SE, 375 by 667', { height: 667, strip: 20, under: 49, keyboard: 260 }],
];

/** The height the phone gives a part: its own, or its padding and what is in it (one line of words). */
function heightOf(n: Node): number {
  const s = css(n);
  if (typeof s.height === 'number') return s.height;
  const inside = n.type === 'Text' ? Number(s.lineHeight ?? Number(s.fontSize ?? 14) * 1.2)
    : kids(n).map(heightOf).reduce((a, b) => (String(s.flexDirection ?? 'column').startsWith('row') ? Math.max(a, b) : a + b), 0);
  return Math.max(Number(s.minHeight ?? 0), inside + pad(s, 'Top') + pad(s, 'Bottom'));
}
const page = (n: Node) => n.props.testID === 'community-challenge-detail-screen';
/** Where a part starts in its parent, as onLayout says it (the page's own padding is the strip, which its native view adds). */
function yIn(n: Node, phone: Phone): number {
  const parent = n.parent as Node;
  const before = kids(parent).slice(0, kids(parent).indexOf(n));
  return (page(parent) ? phone.strip : pad(css(parent), 'Top')) + before.reduce((sum, b) => sum + heightOf(b), 0);
}

const realOS = Platform.OS;
let client: QueryClient;
beforeEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(() => { client.clear(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); });

/** The nearest parent that listens for its place: React Native's keyboard view. */
const keyboardView = (view: RenderResult): Node => {
  let n = view.getByTestId('community-challenge-composer-field') as unknown as Node | null;
  while (n && !(n.type === 'View' && typeof n.props.onLayout === 'function')) n = n.parent;
  return n as Node;
};

it('React Native counts the keyboard view from its parent (what this test rests on)', () => {
  const source = readFileSync(require.resolve('react-native/Libraries/Components/Keyboard/KeyboardAvoidingView.js'), 'utf8');
  expect(source).toContain('this._frame = event.nativeEvent.layout;');
  expect(source).toContain('return Math.max(frame.y + frame.height - keyboardY, 0);');
});

it.each(PHONES)('on %s the note box and Send sit on the keyboard', async (_name, phone) => {
  const view = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: phone.strip, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: phone.height } }}>
      <QueryClientProvider client={client}><CommunityChallengeDetailScreen /></QueryClientProvider>
    </SafeAreaProvider>,
  );
  await view.findByTestId('community-challenge-composer-field', {}, { timeout: 20_000 });
  const lift = keyboardView(view);
  let top = 0; // from the top of the phone
  for (let n: Node = lift; !page(n); n = n.parent as Node) top += yIn(n, phone);
  const bottom = phone.height - phone.under;
  expect(top).toBeGreaterThanOrEqual(phone.strip); // under the strip, with or without the bar in it
  await fireEvent(lift as never, 'layout', { nativeEvent: { layout: { x: 0, y: yIn(lift, phone), width: 390, height: bottom - top } }, persist: () => undefined });
  const keyboardTop = phone.height - phone.keyboard;
  await act(async () => {
    DeviceEventEmitter.emit('keyboardWillShow', { endCoordinates: { screenX: 0, screenY: keyboardTop, width: 390, height: phone.keyboard }, duration: 0, easing: 'keyboard' });
  });
  const boxEndsAt = bottom - pad(css(keyboardView(view)), 'Bottom');
  expect(boxEndsAt).toBe(keyboardTop);
});
