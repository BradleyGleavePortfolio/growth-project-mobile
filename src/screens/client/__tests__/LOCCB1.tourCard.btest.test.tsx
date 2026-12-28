/** LO round 1 of mobile#1335: a new client on the tour opens the chat; what the coach wrote must stay in sight. */
import React from 'react';
import { Platform, Text } from 'react-native';
import { act, cleanup, render, type RenderResult } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import api from '../../../services/api';
import { queryClient } from '../../../services/queryClient';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import MessagesScreen from '../MessagesScreen';
import OldPlace from '../LOCCB1Old';
import MendedOverlay from '../../../components/tutorial/LOCCB1Overlay';
import TutorialOverlay from '../../../components/tutorial/TutorialOverlay';
import { useTutorialStore } from '../../../tutorial/tutorialStore';
import { TUTORIAL_STEPS } from '../../../tutorial/tutorialSteps';

const mockServer = { rows: [] as object[], headers: {} as object, read: async (): Promise<void> => undefined };
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(async () => ({ data: {} })), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  messagesApi: {
    list: async () => { await mockServer.read(); return { data: { messages: mockServer.rows }, headers: mockServer.headers }; },
    coachReview: async () => ({ data: { coachReviewedAt: null } }), send: jest.fn(), markRead: async () => ({ data: {} }),
  },
}));
jest.mock('../../../services/realtime', () => ({ subscribeToMessages: () => () => undefined }));
const mockMe = { id: 'client-1', role: 'student', name: 'Jordan Blake', firstName: 'Jordan', coach_id: 'coach-9' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockMe }));
jest.mock('../../../lib/userCache', () => ({ ...jest.requireActual('../../../lib/userCache'), readUserCacheSync: () => mockMe }));
jest.mock('../../../hooks/useFeatureFlags', () => { const flags = { messaging_core_v2: true }; return { useFeatureFlags: () => ({ flags }) }; });
jest.mock('../../../hooks/useBlockedUsersHydration', () => ({ useBlockedUsersHydration: () => ({ serverHydrationComplete: true }), readBlockList: async () => undefined }));
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, c3StyleB: true, romanDraftMark: true, shareSendV1: true, clientTutorial: true } };
});
jest.mock('../../../storage/mmkv', () => {
  const store = { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined };
  return { prefsStorage: store, cacheStorage: store };
});
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true })); // the card stands still at once
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => undefined) }));
jest.mock('expo-status-bar', () => ({ StatusBar: ({ style }: { style: string }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').Text, null, `clock-${style}`) }));
// An icon as the phone draws it: one letter of its own font, as wide as it is high. Its name is its test id.
jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ name, size, color }: { name: string; size: number; color: string }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').Text, { testID: `icon-${name}`, style: { fontFamily: 'ionicons', fontSize: size, color } }, '\ue000') }));

const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));

const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const Pale = () => <Text>a page</Text>;
const settle = () => act(async () => { for (let i = 0; i < 6; i += 1) await new Promise((resolve) => { setTimeout(resolve, 0); }); });
const partsOf = (part: Part | string): Part[] => (typeof part === 'string' ? [] : [part, ...(part.children ?? []).flatMap(partsOf)]);
const drawn = (u: { toJSON: RenderResult['toJSON'] }) => [u.toJSON()].flat().flatMap((p) => partsOf(p as unknown as Part));
const page = (u: RenderResult) => drawn(u).filter((p) => (p.children ?? []).some((c) => typeof c !== 'string' && c.props?.testID === 'c3b-header'));
const end = (p: Placed) => p.y + p.height;
const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1); yesterday.setHours(18, 40, 0, 0);
const HELLO = 'Welcome, Jordan. What would you like to reach first?';
// The server's own first hello, with the names put in (coach-welcome, 13 minutes after the first questions).
const USUAL = ("Hi {first_name}, it's {coach_first_name}. Welcome in. Your plan and targets are ready. Message me here anytime.")
  .replace(/\{\{?\s*first_name\s*\}?\}/g, 'Jordan').replace(/\{\{?\s*coach_first_name\s*\}?\}/g, 'Sam');
const inset = { top: 47, bottom: 34, left: 0, right: 0 };

const openWithTour = async (Page: React.ComponentType, Overlay: typeof TutorialOverlay, step: string, gateIndex: number) => {
  const u = await render(
    <SafeAreaInsetsContext.Provider value={inset}>
      <NavigationContainer ref={nav} initialState={{ index: 1, routes: [{ name: 'Home' }, { name: 'Messages' }] }}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Home" component={Pale} />
          <Stack.Screen name="Messages" component={Page} />
        </Stack.Navigator>
      </NavigationContainer>
      <Overlay tabs={['Home', 'WorkoutTab', 'Log', 'CalendarTab', 'MoreTab', 'CommunityTab']} onNavigate={jest.fn()} />
    </SafeAreaInsetsContext.Provider>,
  );
  await act(async () => {
    const now = useTutorialStore.getState();
    useTutorialStore.setState({
      hydrated: true, userId: 'client-1', coachLinked: true, firstName: 'Jordan', celebration: null, notice: null, priming: false, targets: {},
      currentPath: ['Home', 'Messages'], payload: { coach: { display_name: 'Sam' }, program: { name: 'Strength base' } } as never,
      tutorial: { ...now.tutorial, status: 'active', stepIndex: TUTORIAL_STEPS.findIndex((x) => x.id === step), gateIndex, outcomes: {} },
    });
  });
  await settle();
  return u;
};
/** How much of the coach's message lies under the tour's card, in points, and how high the message is. */
const underTheCard = (u: RenderResult, phone: { width: number; height: number; fontScale: number }) => {
  const laid = onPhone(page(u), phone);
  const overlay = drawn(u).filter((p) => p.props?.testID === 'tutorial-overlay');
  const over = onPhone([{ type: 'View', props: { style: { flex: 1 } }, children: overlay }], phone);
  const card = over.find(({ part }) => part.props?.testID === 'tutorial-card') as Placed;
  const hello = laid.find(({ part }) => String(part.props?.accessibilityLabel).startsWith('Message: ')) as Placed;
  const bar = laid.find(({ part }) => part.props?.testID === 'c3b-header') as Placed;
  const covered = Math.max(0, Math.min(end(card), end(hello)) - Math.max(card.y, hello.y));
  console.info(`LAID ${phone.width}x${phone.height}@${phone.fontScale} bar ends ${Math.round(end(bar))} card ${Math.round(card.y)}-${Math.round(end(card))} hello ${Math.round(hello.y)}-${Math.round(end(hello))} covered ${Math.round(covered)} of ${Math.round(hello.height)}`);
  return Math.round(covered);
};
const os = Platform.OS;
beforeEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
  Object.assign(mockServer, { rows: [{ id: 'a', coach_id: 'coach-9', client_id: 'client-1', sender_id: 'coach-9', sender_role: 'coach', body: HELLO, created_at: yesterday.toISOString() }], headers: {}, read: async () => undefined });
  (api.get as unknown as jest.Mock).mockImplementation(async (url: string) => (url === '/v1/clients/me/coach'
    ? { data: { id: 'coach-9', name: 'Sam Carter', avatar_url: null } } : { data: { items: [], next_cursor: null, total_unread: 0 } }));
});
afterEach(async () => {
  await cleanup();
  queryClient.clear();
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
});

const PAGES: [string, unknown, typeof TutorialOverlay][] = [
  ['this head', MessagesScreen, TutorialOverlay],
  ['the short chat at the foot, as main has it', OldPlace, TutorialOverlay],
  ['trial mend: the card at the foot while the chat is in front', MessagesScreen, MendedOverlay],
];
const PHONES = [[390, 844, 1], [412, 915, 1], [360, 780, 1.3]] as const;
const WAYS = [
  ['the step "Message your coach"', 'first_message', 1],
  ['the step "Log your first meal", a notice of the message was tapped', 'first_meal', 1],
] as const;
const cases = PHONES.flatMap((phone) => WAYS.flatMap((way) => [['short', HELLO], ['the usual first hello', USUAL]].map((words) => [...phone, ...way, ...words] as const)));

describe.each(PAGES)('%s', (_which, Page, Overlay) => {
  it.each(cases)("%i by %i, text times %d, %s (%s %i): the tour's card does not lie over the coach's first message (%s)", async (width, height, fontScale, _way, step, gate, _name, words) => {
    Object.assign(mockWindow, { width, height, fontScale });
    (mockServer.rows[0] as { body: string }).body = words;
    const u = await openWithTour(Page as React.ComponentType, Overlay, step, gate);
    expect(u.getByTestId('tutorial-card')).toBeTruthy();
    expect(underTheCard(u, { width, height, fontScale })).toBe(0);
  });
});
