/**
 * KEYBOARD-FOLLOWUP-M fix round 1 (from the LS seat's LS1106.tabBarInset): the client tab bar and the keyboard.
 * iPhone: React Native works out automaticallyAdjustKeyboardInsets once, from where the scroll area ends when the keyboard
 * is announced (RCTScrollViewComponentView.mm, _keyboardWillChangeFrame). A bar that then steps aside lets the page grow
 * down by the bar, and the room to scroll is short by it: the last part of the page stays behind the keyboard. So the bar
 * stays where it is, behind the keyboard. Android: the bar steps aside, and the page measures itself again.
 * The payment lines a locked client has between the page and the bar (DunningOwnScreen) follow the same rule
 * (KEYBOARD-COACH-M, from the LS seat's LS1106r2.lockedClient).
 * The real pages, in a real tab navigator, with the option ClientNavigator.tsx gives (clientTabLabels.test.tsx has the real
 * ClientNavigator). The arithmetic is React Native's; no iPhone was used.
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { DeviceEventEmitter, Platform, StyleSheet, View } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

jest.mock('../screens/client/active-workout/line/lineSwitch', () => ({ LINE_PAGES: false })); // the page before "Line by line" (LINE-TESTS-MOVE-M)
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
jest.mock('../lib/bloodworkDisclaimerHelper', () => ({ hasAcknowledgedDisclaimer: jest.fn(async () => true) }));
jest.mock('../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, status: 'active', checking: false, confirmedActive: true, refreshEntitlement: jest.fn(), openPlans: jest.fn() }),
}));
const mockLocked = { enabled: true, state: 'locked', purchase_id: 'p1', amount_cents: 15000, currency: 'usd', failed_at: '2026-12-01T15:00:00.000Z',
  lockout_at: '2026-12-11T15:00:00.000Z', locked_at: '2026-12-11T15:07:00.000Z', day: 12, coach_name: 'Avery', card_last4: null, card_brand: null };
jest.mock('../entitlements/dunning/DunningLockoutProvider', () => ({ useDunning: () => ({ status: mockLocked, locked: true, updateCard: jest.fn(), messageCoach: jest.fn() }) }));
jest.mock('../components/tutorial/TutorialTarget', () => ({ __esModule: true, default: ({ children }: { children: unknown }) => children }));
jest.mock('../storage/activeWorkoutSession', () => ({
  loadActiveWorkoutSession: jest.fn(async () => null), saveActiveWorkoutSession: jest.fn(async () => undefined), clearActiveWorkoutSession: jest.fn(async () => undefined),
}));

import { DunningOwnScreen } from '../entitlements/dunning/DunningOwnScreen';
import ActiveWorkoutScreen from '../screens/client/ActiveWorkoutScreen';
import BloodworkEntryScreen from '../screens/client/BloodworkEntryScreen';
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
  ['the live workout: its notes box', 'Workout notes', 'Workout notes', () => <ActiveWorkoutScreen />, { routineName: 'Pull day', exercises: JSON.stringify(sets) }],
  ['the daily check-in: Save check-in under the notes', 'Check-in notes', 'Save check-in', () => <HabitsScreen initialTab="checkin" />, {}],
  ['lab results: Submit under the last box', 'Reference high (optional)', 'Submit to coach for review', () => <BloodworkEntryScreen />, {}],
];
const PHONES = {
  ios: [{ width: 390, height: 844, top: 47, home: 34, keyboardTop: 508 }, { width: 375, height: 667, top: 20, home: 0, keyboardTop: 407 },
    { width: 320, height: 568, top: 20, home: 0, keyboardTop: 315 }],
  android: [{ width: 360, height: 800, top: 24, home: 48, keyboardTop: 504 }, { width: 360, height: 640, top: 24, home: 48, keyboardTop: 344 }],
};
const cases = (os: 'ios' | 'android') => PHONES[os].flatMap((phone) => PAGES.map(([name, ...page]) => [`${phone.width} x ${phone.height}`, name, phone, ...page] as const));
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

/** CHECKIN-C-M: Save check-in is pinned under the scroll area, so that page rises as a whole instead of its list. */
const pinned = (button: string) => button === 'Save check-in';
async function expectPinnedRises(above: (label: string) => Node[], labels: string[], phone: Phone, pageEnd: () => number) {
  const end = pageEnd();
  const measure = jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, phone.width, end, 0, 0));
  const lifted = () => labels.map((label) => Math.max(...above(label).filter((n) => n.type === 'View').map((n) => styleOf(n).paddingBottom ?? 0)));
  for (const node of above(labels[0]).filter((n) => n.type === 'View' && typeof n.props.onLayout === 'function')) {
    await fireEvent(node as unknown as Parameters<typeof fireEvent>[0], 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: phone.width, height: end } }, persist: () => undefined });
  }
  await keyboard('keyboardWillShow', phone, phone.keyboardTop);
  // The page ends at the bar, which stays: it rises by what the keyboard covers of the page, never by the bar as well.
  expect(lifted()).toEqual(labels.map(() => pageEnd() - phone.keyboardTop));
  measure.mockImplementation(() => undefined); // the jest setup's own answer: none; the next page asks as well
}

describe('iPhone: the bar stays behind the keyboard, so the room to scroll React Native sets is the room the page needs', () => {
  beforeEach(() => answerAs('ios'));

  it.each(cases('ios'))('%s, %s', async (_size, _name, phone, field, button, page, params) => {
    const { view, client, above, barAside, pageEnd } = await open(phone, field, page, params);
    if (pinned(button)) {
      await expectPinnedRises(above, [field, button], phone, pageEnd);
      expect(barAside()).toBe(false);
      await keyboard('keyboardWillHide', phone, phone.height);
      await view.unmount();
      client.clear();
      return;
    }
    const lifts = (n: Node) => /ScrollView$/.test(n.type) && n.props.automaticallyAdjustKeyboardInsets === true;
    expect([above(field).some(lifts), above(button).some(lifts)]).toEqual([true, true]);
    const roomToScroll = pageEnd() - phone.keyboardTop; // what React Native sets, once, as the keyboard is announced
    await keyboard('keyboardWillShow', phone, phone.keyboardTop);
    expect({ roomToScroll }).toEqual({ roomToScroll: pageEnd() - phone.keyboardTop });
    expect(barAside()).toBe(false);
    await keyboard('keyboardWillHide', phone, phone.height);
    client.clear();
  });
});

describe('Android: the bar steps aside as before, and the page ends at the keyboard once it has grown', () => {
  beforeEach(() => answerAs('android'));

  it.each(cases('android'))('%s, %s', async (_size, _name, phone, field, button, page, params) => {
    let end = () => phone.height;
    jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, phone.width, end(), 0, 0));
    const { view, client, above, barAside, pageEnd } = await open(phone, field, page, params);
    end = pageEnd;
    const lifted = () => [field, button].map((label) => Math.max(...above(label).filter((n) => n.type === 'View').map((n) => styleOf(n).paddingBottom ?? 0)));
    expect(barAside()).toBe(false);
    await keyboard('keyboardDidShow', phone, phone.keyboardTop);
    expect(barAside()).toBe(true);
    // The page has the bar's place now, and Android lays it out again: every parent that listens hears its new size.
    for (const node of above(field).filter((n) => n.type === 'View' && typeof n.props.onLayout === 'function')) {
      await fireEvent(node as unknown as Parameters<typeof fireEvent>[0], 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: phone.width, height: end() } }, persist: () => undefined });
    }
    expect(lifted()).toEqual([phone.height - phone.keyboardTop, phone.height - phone.keyboardTop]);
    await keyboard('keyboardDidHide', phone, phone.height - phone.home);
    await view.unmount();
    client.clear();
  });
});

describe('a client whose plan is paused for a failed payment: the payment lines between the page and the bar', () => {
  const lockedCases = (os: 'ios' | 'android') => cases(os).filter(([, name]) => !name.startsWith('lab')); // the lab page has no payment lines
  const openLocked = async (phone: Phone, field: string, page: () => React.ReactElement, params: Record<string, unknown>) => {
    jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, phone.width, phone.height, 0, 0));
    const opened = await open(phone, field, () => <DunningOwnScreen surface="Here">{page()}</DunningOwnScreen>, params);
    return { ...opened, underThePage: () => ({ bar: !opened.barAside(), lines: opened.view.queryByTestId('dunning-banner') !== null }) };
  };

  it.each(lockedCases('ios'))('iPhone, %s, %s: the lines stay, so the room to scroll is right', async (_size, _name, phone, field, button, page, params) => {
    answerAs('ios');
    const { view, client, above, underThePage } = await openLocked(phone, field, page, params);
    const lifts = (n: Node) => /ScrollView$/.test(n.type) && n.props.automaticallyAdjustKeyboardInsets === true;
    expect([above(field).some(lifts), above(button).some(lifts)]).toEqual(pinned(button) ? [false, false] : [true, true]);
    for (const moment of ['keyboardWillShow', 'keyboardDidShow']) { // React Native sets its room at the first, once
      await keyboard(moment, phone, phone.keyboardTop);
      expect({ moment, ...underThePage() }).toEqual({ moment, bar: true, lines: true });
    }
    await keyboard('keyboardDidHide', phone, phone.height);
    await view.unmount();
    client.clear();
  });

  it.each(lockedCases('android'))('Android, %s, %s: the lines step aside with the bar and come back', async (_size, _name, phone, field, _button, page, params) => {
    answerAs('android');
    const { view, client, underThePage } = await openLocked(phone, field, page, params);
    expect(underThePage()).toEqual({ bar: true, lines: true });
    await keyboard('keyboardDidShow', phone, phone.keyboardTop);
    expect(underThePage()).toEqual({ bar: false, lines: false });
    await keyboard('keyboardDidHide', phone, phone.height - phone.home);
    expect(underThePage().lines).toBe(true); // the bar comes back by its own animation
    await view.unmount();
    client.clear();
  });
});
