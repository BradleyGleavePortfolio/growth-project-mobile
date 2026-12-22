/**
 * LS lens, round 1 on m#1106: on iPhone the last part of three client pages stays behind the keyboard.
 * React Native works out automaticallyAdjustKeyboardInsets once, from where the scroll area ends when the keyboard is
 * announced (RCTScrollViewComponentView.mm:187, _keyboardWillChangeFrame). The client tab bar then steps aside
 * (ClientNavigator.tsx:830, tabBarHideOnKeyboard), the page grows down by the bar, and the inset is not worked out again:
 * it is short by the bar, 64 plus the home indicator. The real pages, in a real tab navigator with the app's own option.
 * Green once the bar stays put on iPhone (behind the keyboard anyway), or once these pages lift without that inset.
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { DeviceEventEmitter, Platform, StyleSheet } from 'react-native';
import { act, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, isFeatureEnabled: (name: string) => name === 'bloodwork' || actual.isFeatureEnabled(name) };
});
let mockParams: Record<string, unknown> = {};
const mockNavigation = {
  navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), replace: jest.fn(), addListener: () => () => undefined,
  getState: () => ({ index: 0, routes: [{ name: 'Here' }], routeNames: ['CommunityTab', 'CommunitySpaceChat'] }),
};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation, useRoute: () => ({ params: mockParams }), useIsFocused: () => true,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
const mockUser = { id: 'client-1', role: 'student', email: 'jo@example.org', name: 'Jo Lee', firstName: 'Jo', coach_id: 'coach-1', profile: {} };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../services/api', () => {
  const answer = () => jest.fn(async () => ({ data: [] }));
  const group = () => new Proxy({} as Record<string, unknown>, { get: (t, k: string) => (t[k] ??= answer()) });
  return {
    __esModule: true, default: { get: jest.fn(async (url: string) => ({ data: url.endsWith('/members')
      ? { members: [{ user_id: 'u-2', display_name: 'Sam Hall', role: 'student' }], next_cursor: null } : {} })), post: answer(), delete: answer() },
    authApi: { me: jest.fn(async () => ({ data: { id: 'client-1', role: 'student', profile: {} } })),
      getSignupPolicy: jest.fn(async () => ({ data: { invite_code_required: false, providers: ['email'] } })), getInvitePreview: answer() },
    isAccountDeletedError: () => false,
    deletionApi: { getDeletionStatus: jest.fn(async () => ({ data: { state: 'none' } })) },
    profileApi: group(), notificationsApi: group(), habitsApi: group(), checkInsApi: group(), workoutApi: group(), consentApi: group(),
  };
});
jest.mock('../api/coachSharingApi', () => ({ readCoachSharing: jest.fn(async () => ({ kind: 'ok', state: {} })) }));
jest.mock('../lib/bloodworkDisclaimerHelper', () => ({ hasAcknowledgedDisclaimer: jest.fn(async () => true) }));
jest.mock('../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, status: 'active', checking: false, confirmedActive: true, refreshEntitlement: jest.fn(), openPlans: jest.fn() }),
}));
jest.mock('../components/tutorial/TutorialTarget', () => ({ __esModule: true, default: ({ children }: { children: unknown }) => children }));
jest.mock('../storage/activeWorkoutSession', () => ({
  loadActiveWorkoutSession: jest.fn(async () => null), saveActiveWorkoutSession: jest.fn(async () => undefined), clearActiveWorkoutSession: jest.fn(async () => undefined),
}));

import ActiveWorkoutScreen from '../screens/client/ActiveWorkoutScreen';
import BloodworkEntryScreen from '../screens/client/BloodworkEntryScreen';
import HabitsScreen from '../screens/client/HabitsScreen';

type Node = { type: string; parent: Node | null; props: Record<string, unknown> };
const parents = (node: Node): Node[] => (node.parent ? [node.parent, ...parents(node.parent)] : []);
const PHONE = { width: 390, height: 844, top: 47, home: 34, keyboardTop: 508 };
const BAR = 64 + PHONE.home; // ClientNavigator.tsx:838
const navigator = fs.readFileSync(path.join(__dirname, '../navigation/ClientNavigator.tsx'), 'utf8');
const stepsAsideOnIphone = /tabBarHideOnKeyboard: true,/.test(navigator);

const realOS = Platform.OS;
beforeEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' }); });
afterEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); });

const sets = [1, 2].map((n) => ({ exerciseId: `ex-${n}`, exerciseName: `Exercise ${n}`, muscleGroup: 'back', restSec: 60, sets: 3, reps: 8, weightLbs: 100 }));
const PAGES: Array<[string, string, () => React.ReactElement, Record<string, unknown>]> = [
  ['the live workout: its notes box', 'Workout notes', () => <ActiveWorkoutScreen />, { routineName: 'Pull day', exercises: JSON.stringify(sets) }],
  ['the daily check-in: Save check-in under the notes', 'Check-in notes', () => <HabitsScreen initialTab="checkin" />, {}],
  ['lab results: Submit under the last box', 'Reference high (optional)', () => <BloodworkEntryScreen />, {}],
];

it.each(PAGES)('%s can be scrolled out from behind the iPhone keyboard', async (_name, field, page, params) => {
  mockParams = params;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const Tab = createBottomTabNavigator();
  const view = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: PHONE.top, bottom: PHONE.home, left: 0, right: 0 }, frame: { x: 0, y: 0, width: PHONE.width, height: PHONE.height } }}>
      <QueryClientProvider client={client}><NavigationContainer>
        <Tab.Navigator screenOptions={{ headerShown: false, tabBarHideOnKeyboard: stepsAsideOnIphone, tabBarStyle: { height: BAR }, tabBarButtonTestID: 'tab' }}>
          <Tab.Screen name="Here" component={page} />
        </Tab.Navigator>
      </NavigationContainer></QueryClientProvider>
    </SafeAreaProvider>,
  );
  await waitFor(() => expect(view.getByLabelText(field)).toBeTruthy());
  const box = () => view.getByLabelText(field) as unknown as Node;
  const barAside = () => parents(view.getByTestId('tab') as unknown as Node)
    .some((n) => (StyleSheet.flatten(n.props.style as never) as { position?: string } | undefined)?.position === 'absolute');
  /** How much of the page the keyboard covers: the page ends at the bar, or at the glass once the bar is out of the way. */
  const covered = () => PHONE.height - (barAside() ? 0 : BAR) - PHONE.keyboardTop;
  const usesTheInset = parents(box()).some((n) => /ScrollView$/.test(n.type) && n.props.automaticallyAdjustKeyboardInsets === true);

  const inset = covered(); // what React Native sets, once
  await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { endCoordinates: { screenX: 0, screenY: PHONE.keyboardTop, width: PHONE.width, height: PHONE.height - PHONE.keyboardTop }, duration: 0, easing: 'keyboard' }); });
  if (usesTheInset) expect({ roomToScroll: inset }).toEqual({ roomToScroll: covered() });
  await act(async () => { DeviceEventEmitter.emit('keyboardWillHide', { endCoordinates: { screenX: 0, screenY: PHONE.height, width: PHONE.width, height: 0 }, duration: 0, easing: 'keyboard' }); });
  client.clear();
});
