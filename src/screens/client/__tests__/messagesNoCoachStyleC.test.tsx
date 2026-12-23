/**
 * MESSAGES-NO-COACH-C-M: Messages without a coach is the owner's picked page (MOCK-C3 style B, B_coachless) at both its
 * doors, the list and the thread's own page: a serif title on the sand and one green coach card. Drawn in real tabs and
 * stacks, so a press lands on a real page and a tab that comes back to the front reads again. The words and the join
 * itself are pinned by MessagesScreenNoCoach and MessagesInboxScreen.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { CoachCodeSheetProps } from '../../../components/coachless/CoachCodeSheet';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../storage/mmkv', () => {
  const none = { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined };
  return { cacheStorage: none, prefsStorage: none };
});
const mockThread = jest.fn();
const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn(), delete: jest.fn() },
  messagesApi: {
    list: () => mockThread(),
    coachReview: jest.fn(async () => ({ data: { coachReviewedAt: null } })),
    send: jest.fn(),
    markRead: jest.fn(async () => ({ data: {} })),
  },
  profileApi: { get: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('../../../services/realtime', () => ({ subscribeToMessages: () => () => undefined }));
let mockCodes = true;
jest.mock('../../../hooks/useFeatureFlags', () => ({
  useFeatureFlags: () => ({ flags: { messaging_core_v2: false, coachless_home: mockCodes } }),
}));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { romanChat: true, c3StyleB: true } }));
/** Who is signed in, as the phone keeps it; the coach arrives here. */
let mockUser: Record<string, unknown> = {};
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../lib/userCache', () => ({ ...jest.requireActual('../../../lib/userCache'), readUserCacheSync: () => mockUser }));
jest.mock('../../../hooks/useBlockedUsersHydration', () => ({ useBlockedUsersHydration: () => ({ serverHydrationComplete: true }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../services/accountBinding', () => ({ captureAccountBinding: async () => null, bindingIsCurrent: () => false }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => undefined) }));
// JoinCoachState keeps its own useClientNeedsCoach here; the community parts of that file are not on these pages.
jest.mock('../../../hooks/useCommunity', () => ({ useCommunityMe: () => ({}) }));
jest.mock('../../../components/community/FormerCoach', () => ({ useFormerCoach: () => null, FormerCoachEntry: () => null }));
jest.mock('../../../components/community/CommunityTermsGate', () => () => null);
jest.mock('../../community/CommunityDmThreadScreen', () => () => null);
jest.mock('../../../components/coachless/CoachCodeSheet', () => {
  const { Text: T } = jest.requireActual('react-native');
  return (p: CoachCodeSheetProps) => (p.visible ? <T testID="code-sheet">Enter a coach code</T> : null);
});
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
/** RootNavigator's own door for "Join a coach": the thread's page with the code sheet over it. */
const mockJoin = () => nav.navigate('Home', { screen: 'Messages', params: { openCoachCode: true } });
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ messageCoach: () => mockJoin() }) }));

import MessagesInboxScreen from '../MessagesInboxScreen';
import MessagesScreen from '../MessagesScreen';
import { lightTokens, radius } from '../../../theme/tokens';

const Tabs = createBottomTabNavigator();
const HomeStack = createNativeStackNavigator();
const MoreStack = createNativeStackNavigator();
const page = (name: string) => () => <Text testID={`at-${name}`}>{name}</Text>;
const [HomeMain, More, Support, Chats, Food] = ['HomeMain', 'MoreIndex', 'SupportInbox', 'RomanConversations', 'Food'].map(page);
const Home = () => (
  <HomeStack.Navigator screenOptions={{ headerShown: false }}>
    <HomeStack.Screen name="HomeMain" component={HomeMain} />
    <HomeStack.Screen name="MessagesInbox" component={MessagesInboxScreen as React.ComponentType} />
    <HomeStack.Screen name="Messages" component={MessagesScreen} />
  </HomeStack.Navigator>
);
const You = () => (
  <MoreStack.Navigator screenOptions={{ headerShown: false }}>
    <MoreStack.Screen name="MoreIndex" component={More} />
    <MoreStack.Screen name="SupportInbox" component={Support} />
    <MoreStack.Screen name="RomanConversations" component={Chats} />
  </MoreStack.Navigator>
);
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const go = async (...a: [string, object?]) => { await act(async () => nav.navigate(...a)); await settle(); };
/** The two doors: the list (Home's coach entry) and the thread's own page (a notice, Food, Your plan). */
const DOORS = [['the list', 'MessagesInbox', 'inbox-coach', 'inbox-join', 'inbox-support'],
  ['the thread', 'Messages', 'messages-no-coach-card', 'messages-no-coach-code', 'messages-no-coach-support']] as const;
async function open(screen: string) {
  const v = await render(
    <NavigationContainer ref={nav}>
      <Tabs.Navigator screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="Home" component={Home} /><Tabs.Screen name="Food" component={Food} /><Tabs.Screen name="MoreTab" component={You} />
      </Tabs.Navigator>
    </NavigationContainer>,
  );
  await go('Home', { screen, initial: false });
  return v;
}
const at = () => nav.getCurrentRoute()?.name;

type Node = { props: Record<string, unknown>; children: (Node | string)[]; type: unknown };
const css = (n: unknown) => {
  const st = (n as Node).props.style;
  return (StyleSheet.flatten((typeof st === 'function' ? st({ pressed: false }) : st) as object) ?? {}) as Record<string, unknown>;
};
/** What is drawn, without the ids: two cards are one look when these are equal. */
const drawn = (n: Node | string): unknown => (typeof n === 'string' ? n
  : [n.type, css(n), n.props.accessibilityRole, n.props.accessibilityLabel, n.props.maxFontSizeMultiplier, n.children.map(drawn)]);
/** What VoiceOver stops at, in order: a button by its label, never the words inside it again. */
const spoken = (n: Node | string): string[] => {
  if (typeof n === 'string') return [];
  if (n.props.accessible === true || n.props.accessibilityRole === 'button') return [`${n.props.accessibilityLabel} (${n.props.accessibilityRole})`];
  const words = n.children.filter((c): c is string => typeof c === 'string').join('');
  return words ? [`${words}${n.props.accessibilityRole ? ` (${n.props.accessibilityRole})` : ''}`] : n.children.flatMap(spoken);
};

const NO_COACH = { response: { status: 409, data: { code: 'NO_COACH_ASSIGNED' } } };
const SAYS = 'No coach connected';
const alone = () => { mockUser = { id: 'client-1', role: 'student' }; mockThread.mockRejectedValue(NO_COACH); };
const coached = () => {
  mockUser = { id: 'client-1', role: 'student', coach_id: 'coach-9' };
  mockGet.mockImplementation(async (u: string) => ({ data: u === '/v1/clients/me/coach' ? { id: 'coach-9', name: 'Sam Carter' } : u === '/messages/unread-count' ? { total: 0 } : {} }));
};

beforeEach(() => {
  jest.clearAllMocks();
  mockCodes = true;
  mockGet.mockResolvedValue({ data: {} });
  alone();
});

it.each(DOORS)('%s: a serif title on the sand, then the green card: Join a coach in cream, Contact support outlined', async (_door, screen, card, join, support) => {
  const v = await open(screen);
  expect(css(v.getByTestId(card))).toMatchObject({ backgroundColor: lightTokens.accent, borderRadius: radius.sheet });
  expect(v.getByText('Messages').props.accessibilityRole).toBe('header');
  expect(css(v.getByText('Messages'))).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', color: lightTokens.textPrimary });
  expect(css(v.getByText(SAYS)).color).toBe(lightTokens.textOnAccent);
  expect(css(v.getByTestId(join))).toMatchObject({ backgroundColor: lightTokens.textOnAccent, minHeight: 48, borderRadius: radius.button });
  expect(css(v.getByTestId(support))).toMatchObject({ borderWidth: 1, minHeight: 48 });
  expect(css(v.getByTestId(support)).backgroundColor).toBeUndefined();
});

it('the list and the thread draw the one same card', async () => {
  const v = await open('MessagesInbox');
  const list = drawn(v.getByTestId('inbox-coach') as unknown as Node);
  await go('Home', { screen: 'Messages', initial: false });
  expect(drawn(v.getByTestId('messages-no-coach-card') as unknown as Node)).toEqual(list);
});

it.each(DOORS)('%s: VoiceOver reads the card in order, each thing once', async (_door, screen, card) => {
  const v = await open(screen);
  expect(spoken(v.getByTestId(card) as unknown as Node)).toEqual([
    'Your coach', `${SAYS} (header)`, 'Messages open once you join a coach. Need help finding one? Contact support.',
    'Join a coach (button)', 'Contact support (button)',
  ]);
});

// At 320 wide a line of the card has 236 pt. "connected" is 128 pt in the title and 75 pt in the text, "Contact" 60 pt on a
// button that may stand beside the other (131 pt at 360 wide). Past these sizes the phone would split the word.
it.each(DOORS)('%s: with the largest text no word of the card is split', async (_door, screen, card, join, support) => {
  const v = await open(screen);
  const inCard = within(v.getByTestId(card));
  const most = (words: string | RegExp) => inCard.getByText(words).props.maxFontSizeMultiplier as number;
  expect(most(SAYS)).toBeLessThanOrEqual(236 / 128.2);
  expect(most('Your coach')).toBeLessThanOrEqual(2); // the small line stays small beside its title
  expect(most(/^Messages open once/)).toBeLessThanOrEqual(236 / 75.3);
  expect(most(/^Messages open once/)).toBeGreaterThanOrEqual(2);
  for (const id of [join, support]) {
    const label = within(v.getByTestId(id)).getByText(/./);
    expect(label.props.maxFontSizeMultiplier).toBeLessThanOrEqual(131 / 60.1);
    expect(label.props.maxFontSizeMultiplier).toBeGreaterThanOrEqual(1.6);
    expect(label.props.numberOfLines).toBeUndefined();
  }
});

it('the list: with the largest text no word under the card is split either', async () => {
  const v = await open('MessagesInbox');
  const most = (words: string | RegExp) => v.getByText(words).props.maxFontSizeMultiplier as number;
  // 320 wide: 164 pt beside Roman's portrait, 236 pt under it, 148 pt between "99+" and the arrow.
  expect(most('Your assistant')).toBeLessThanOrEqual(164 / 76.6);
  expect(most('Roman works with a coach')).toBeLessThanOrEqual(164 / 62.8);
  expect(most(/^Roman reads your plan/)).toBeLessThanOrEqual(236 / 65.2);
  expect(most(/^If someone is in immediate danger/)).toBeLessThanOrEqual(222 / 68.5);
  expect(most('Your conversations with Roman')).toBeLessThanOrEqual(148 / 103.9);
});

it('with coach codes off, Contact support is the one cream button of the thread page', async () => {
  mockCodes = false;
  const v = await open('Messages');
  expect(css(v.getByTestId('messages-no-coach-support')).backgroundColor).toBe(lightTokens.textOnAccent);
  expect(v.queryByTestId('messages-no-coach-code')).toBeNull();
});

it.each(DOORS)('%s: each press has its answer in front: the code sheet, the support page, the page before', async (_door, screen, _card, join, support) => {
  const v = await open(screen);
  await fireEvent.press(v.getByTestId(join));
  await settle();
  expect(v.getByTestId('code-sheet')).toBeTruthy();
  expect(at()).toBe('Messages');
  await go('Home', { screen, initial: false });
  await fireEvent.press(v.getByTestId(support));
  await settle();
  expect(at()).toBe('SupportInbox');
  await go('Home');
  await fireEvent.press(v.getByRole('button', { name: screen === 'Messages' ? 'Go back' : 'Back' }));
  await settle();
  expect(at()).not.toBe(screen);
});

it.each(DOORS)('%s: opened without a coach, a coach arrives, another tab and back: read again, and not said while it reads', async (_door, screen) => {
  const v = await open(screen);
  expect(v.getByText(SAYS)).toBeTruthy();
  await go('Food');
  coached();
  let answer: (r: unknown) => void = () => undefined;
  const slow = new Promise((r) => { answer = r; });
  mockThread.mockReturnValue(slow);
  const reads = mockGet.getMockImplementation() as (u: string) => Promise<unknown>;
  mockGet.mockImplementation(async (u: string) => { await slow; return reads(u); });
  await go('Home');
  expect(at()).toBe(screen);
  expect(v.queryByText(SAYS)).toBeNull(); // the read is still out
  await act(async () => answer({ data: [{ id: 'm1', sender_id: 'coach-9', sender_role: 'coach', body: 'Welcome in', created_at: '2026-12-20T18:00:00.000Z' }] }));
  await settle();
  expect(v.queryByText(SAYS)).toBeNull();
  expect(screen === 'Messages' ? v.getByText('Welcome in') : v.getByLabelText(/^Sam, your coach/)).toBeTruthy();
});

it.each(DOORS)('%s: a client with a coach never sees the card, on a slow line and when the read fails', async (_door, screen) => {
  coached();
  let fail: (e: unknown) => void = () => undefined;
  const slow = new Promise((_r, no) => { fail = no; });
  slow.catch(() => undefined);
  mockThread.mockReturnValue(slow);
  mockGet.mockReturnValue(slow);
  const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const v = await open(screen);
  expect(v.queryByText(SAYS)).toBeNull();
  await act(async () => fail({ response: { status: 500 } }));
  await settle();
  expect(v.queryByText(SAYS)).toBeNull();
  expect(screen === 'Messages' ? v.getByText('Messages could not be loaded. Tap to try again.') : v.getByLabelText('Your coach')).toBeTruthy();
  error.mockRestore();
});
