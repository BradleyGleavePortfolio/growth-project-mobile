/**
 * COMMUNITY-C-M (fix round 1, B1): on an iPhone the note box of a challenge and its Send button stand on the keyboard. It
 * was red at fe93e1279, where the page's keyboard view stood under the bar and the box ended 107 below the keyboard's edge.
 *
 * React Native's iPhone keyboard view counts its own place from its PARENT (layout.y), so whatever stands above that
 * parent is not counted (src/ui/layout/ScreenArea.tsx says so). This walks the drawn page and gives the keyboard view the
 * place the phone would: 390 x 844, a 47 notch, a 60 bar, a tab bar whose top edge is at 761, a keyboard at 508.
 */
import React from 'react';
import { DeviceEventEmitter, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, isFeatureEnabled: () => true, featureFlags: { ...actual.featureFlags, communityChallenges: true } };
});
const mockNavigation = { navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), isFocused: () => true, addListener: () => () => undefined, getState: () => ({ index: 1 }) };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation, useRoute: () => ({ params: { challengeId: 'ch-1' } }),
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1', role: 'student', coach_id: 'coach-1' }) }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../api/communityChallengesApi', () => ({
  communityChallengesApi: {
    getChallenge: jest.fn(async () => ({
      challenge: { id: 'ch-1', workspace_id: 'ws', cohort_id: 'co', created_by_user_id: 'coach-1', title: 'Steps', description: 'Walk.', status: 'active', starts_at: null,
        ends_at: null, metric_key: 'steps', target_value: 1000, unit: 'steps', leaderboard_enabled: false, created_at: '2026-03-01T00:00:00Z', updated_at: '2026-03-01T00:00:00Z', archived: false },
      participation: null,
    })),
    listComments: jest.fn(async () => ({ comments: [], next_cursor: null })),
  },
  CHALLENGE_COMMENTS_PAGE_LIMIT: 20, CHALLENGE_LEADERBOARD_PAGE_LIMIT: 20,
}));

import CommunityChallengeDetailScreen from '../screens/community/CommunityChallengeDetailScreen';

type Node = { type: string; parent: Node | null; children: (Node | string)[]; props: Record<string, any> };
const NOTCH = 47, BAR = 60, TAB_BAR_TOP = 761, KEYBOARD_TOP = 508;

const holds = (n: Node | string, id: string): boolean => typeof n !== 'string' && (n.props.testID === id || n.children.some((c) => holds(c, id)));
/** How far down its parent the phone draws `n`: the parent's own top inset, then what stands above it there. */
const yInParent = (n: Node): number => {
  const parent = n.parent;
  if (!parent) return 0;
  const edges = parent.props.edges;
  const inset = parent.type === 'RNCSafeAreaView' && (Array.isArray(edges) ? edges.includes('top') : !!edges?.top && edges.top !== 'off') ? NOTCH : 0;
  const above = parent.children.slice(0, parent.children.indexOf(n)).filter((c) => holds(c, 'community-challenge-header')).length * BAR;
  return inset + above;
};
const yOnScreen = (n: Node): number => (n.parent ? yInParent(n) + yOnScreen(n.parent) : 0);

const realOS = Platform.OS;
afterEach(() => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }));

it('iPhone: with the keyboard up, the note box and Send of a challenge stand on the keyboard, not behind it', async () => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const view = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: NOTCH, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}>
      <QueryClientProvider client={client}><CommunityChallengeDetailScreen /></QueryClientProvider>
    </SafeAreaProvider>,
  );
  let lift = (await view.findByTestId('community-challenge-composer')) as unknown as Node;
  while (typeof lift.props.onLayout !== 'function') lift = lift.parent as Node; // the keyboard view

  const top = yOnScreen(lift);
  expect([NOTCH, NOTCH + BAR]).toContain(top); // it starts right under the bar, or holds the bar too (as New message does)
  const height = TAB_BAR_TOP - top;
  await fireEvent(lift as never, 'layout', { nativeEvent: { layout: { x: 0, y: yInParent(lift), width: 390, height } }, persist: () => undefined });
  await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: KEYBOARD_TOP, width: 390, height: 336 } }); });

  const lifted = (StyleSheet.flatten(lift.props.style) as { paddingBottom?: number }).paddingBottom ?? 0;
  const boxEndsAt = TAB_BAR_TOP - lifted;
  client.clear();
  expect(boxEndsAt).toBeLessThanOrEqual(KEYBOARD_TOP);
});
