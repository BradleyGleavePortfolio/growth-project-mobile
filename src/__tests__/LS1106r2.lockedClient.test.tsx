/**
 * LS lens, round 2 on m#1106: the round 1 fault (LS-1106 B1) is still there for a client whose payment is locked.
 * On iPhone React Native sets the room for the keyboard once, from where the page ends as the keyboard is announced
 * (RCTScrollViewComponentView.mm, _keyboardWillChangeFrame). For a locked client the live workout and the check-in end at
 * the payment notice (DunningOwnScreen.tsx:18-26), and the notice goes away on keyboardDidShow, after that sum. The page
 * grows by the notice and the room to scroll is short by it: the workout notes box and Save check-in stay behind the
 * keyboard at the very end of the page. The real pages inside the real DunningOwnScreen, under the tab bar as the app sets it.
 * Green once the notice stays on iPhone (it is behind the keyboard anyway), as the tab bar now does.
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
    __esModule: true, default: { get: jest.fn(async () => ({ data: {} })), post: answer(), delete: answer() },
    authApi: { me: jest.fn(async () => ({ data: { id: 'client-1', role: 'student', profile: {} } })) },
    profileApi: group(), notificationsApi: group(), habitsApi: group(), checkInsApi: group(), workoutApi: group(), consentApi: group(),
  };
});
jest.mock('../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, status: 'active', checking: false, confirmedActive: true, refreshEntitlement: jest.fn(), openPlans: jest.fn() }),
}));
jest.mock('../components/tutorial/TutorialTarget', () => ({ __esModule: true, default: ({ children }: { children: unknown }) => children }));
jest.mock('../storage/activeWorkoutSession', () => ({
  loadActiveWorkoutSession: jest.fn(async () => null), saveActiveWorkoutSession: jest.fn(async () => undefined), clearActiveWorkoutSession: jest.fn(async () => undefined),
}));

jest.mock('../entitlements/dunning/DunningLockoutProvider', () => {
  const locked = { enabled: true, state: 'locked', purchase_id: 'p1', amount_cents: 15000, currency: 'usd', failed_at: '2026-12-01T15:00:00.000Z',
    lockout_at: '2026-12-11T15:00:00.000Z', locked_at: '2026-12-11T15:07:00.000Z', day: 12, coach_name: 'Avery', card_last4: null, card_brand: null };
  return { useDunning: () => ({ status: locked, locked: true, updateCard: jest.fn(), messageCoach: jest.fn() }) };
});

import { DunningOwnScreen } from '../entitlements/dunning/DunningOwnScreen';
import ActiveWorkoutScreen from '../screens/client/ActiveWorkoutScreen';
import HabitsScreen from '../screens/client/HabitsScreen';

type Node = { type: string; parent: Node | null; props: Record<string, unknown> };
type Phone = { width: number; height: number; top: number; home: number; keyboardTop: number };
const parents = (node: Node): Node[] => (node.parent ? [node.parent, ...parents(node.parent)] : []);
const styleOf = (node: Node) => (StyleSheet.flatten(node.props.style as never) ?? {}) as { position?: string; paddingBottom?: number };

/** ClientNavigator's own words for the option and the bar's height, read here as the app reads them on this phone. */
const navigator = fs.readFileSync(path.join(__dirname, '../navigation/ClientNavigator.tsx'), 'utf8');
const option = /tabBarHideOnKeyboard: ([^\n]+),\n/.exec(navigator)?.[1] ?? '';
const stepsAside = (): boolean => new Function('Platform', `return ${option}`)(Platform);
const barHeight = (phone: Phone) => Number(/height: (\d+) \+ insets\.bottom,/.exec(navigator)?.[1]) + phone.home;

const realOS = Platform.OS;
const answerAs = (os: typeof Platform.OS) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
afterEach(() => { jest.restoreAllMocks(); answerAs(realOS); });

const sets = [1, 2].map((n) => ({ exerciseId: `ex-${n}`, exerciseName: `Exercise ${n}`, muscleGroup: 'back', restSec: 60, sets: 3, reps: 8, weightLbs: 100 }));
const PAGES: Array<[string, string, string, () => React.ReactElement, Record<string, unknown>]> = [
  ['the live workout: its notes box', 'Workout notes', 'Workout notes', () => <DunningOwnScreen surface="ActiveWorkout"><ActiveWorkoutScreen /></DunningOwnScreen>, { routineName: 'Pull day', exercises: JSON.stringify(sets) }],
  ['the daily check-in: Save check-in under the notes', 'Check-in notes', 'Save check-in', () => <DunningOwnScreen surface="Habits"><HabitsScreen initialTab="checkin" /></DunningOwnScreen>, {}],
];
const PHONES = {
  ios: [{ width: 390, height: 844, top: 47, home: 34, keyboardTop: 508 }, { width: 375, height: 667, top: 20, home: 0, keyboardTop: 407 }],
};
const cases = (os: 'ios') => PHONES[os].flatMap((phone) => PAGES.map(([name, ...page]) => [`${phone.width} x ${phone.height}`, name, phone, ...page] as const));
const keyboard = (name: string, phone: Phone, screenY: number) => act(async () => {
  DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY, width: phone.width, height: phone.height - screenY }, duration: 0, easing: 'keyboard' });
});

async function open(phone: Phone, field: string, page: () => React.ReactElement, params: Record<string, unknown>) {
  mockParams = params;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const Tab = createBottomTabNavigator();
  const view = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: phone.top, bottom: phone.home, left: 0, right: 0 }, frame: { x: 0, y: 0, width: phone.width, height: phone.height } }}>
      <QueryClientProvider client={client}><NavigationContainer>
        <Tab.Navigator screenOptions={{ headerShown: false, tabBarHideOnKeyboard: stepsAside(), tabBarStyle: { height: barHeight(phone) }, tabBarButtonTestID: 'tab' }}>
          <Tab.Screen name="Here" component={page} />
        </Tab.Navigator>
      </NavigationContainer></QueryClientProvider>
    </SafeAreaProvider>,
  );
  await waitFor(() => expect(view.getByLabelText(field)).toBeTruthy());
  const barAside = () => parents(view.getByTestId('tab') as unknown as Node).some((n) => styleOf(n).position === 'absolute');
  return {
    view, client, barAside,
    above: (label: string) => parents(view.getByLabelText(label) as unknown as Node),
    /** Where the page ends: at the bar, or at the glass once the bar is out of the way. */
    pageEnd: () => phone.height - (barAside() ? 0 : barHeight(phone)),
  };
}

describe('iPhone, a client whose payment is locked: nothing under the page goes away after React Native has set its room', () => {
  beforeEach(() => answerAs('ios'));

  it.each(cases('ios'))('%s, %s', async (_size, _name, phone, field, button, page, params) => {
    const { view, client, above, barAside } = await open(phone, field, page, params);
    const lifts = (n: Node) => /ScrollView$/.test(n.type) && n.props.automaticallyAdjustKeyboardInsets === true;
    expect([above(field).some(lifts), above(button).some(lifts)]).toEqual([true, true]);
    const underThePage = () => ({ tabBar: !barAside(), paymentNotice: view.queryByTestId('dunning-banner') !== null });
    await keyboard('keyboardWillShow', phone, phone.keyboardTop); // React Native has just set its room, once
    const counted = underThePage();
    expect(counted).toEqual({ tabBar: true, paymentNotice: true });
    await keyboard('keyboardDidShow', phone, phone.keyboardTop);
    expect(underThePage()).toEqual(counted);
    await keyboard('keyboardDidHide', phone, phone.height);
    client.clear();
  });
});
