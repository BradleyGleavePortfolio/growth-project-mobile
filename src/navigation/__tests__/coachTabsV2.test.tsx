/**
 * COACHTABS (owner 10-15: "its overview, programs, money, calendar, messages,
 * and clients - team is a switch to flip under clients in v1.1"). The real
 * CoachNavigator with screen contents replaced. Flag on: six tabs in that
 * order; Settings, Community and Team stay registered and open from entries.
 * Flag off: today's bar. Either way every navigate() target found by search
 * (rg "navigate\('(SettingsStack|ClientsStack|...)'") and every coach push
 * target lands.
 */
import React from 'react';
import { Alert, Platform, Text, TextInput } from 'react-native';
import {
  NavigationContainer, createNavigationContainerRef, useNavigation, useRoute, type NavigationProp, type ParamListBase,
} from '@react-navigation/native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import * as fs from 'fs';
import * as path from 'path';
import { inBuild } from '../../testSupport/storeBuild';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
// romanChat on registers RomanChat, so the UI-2 Home's Ask Roman entry (flag-gated) lands too.
const mockFlags = { coachCommunity: true, mwbPrograms: true, teamMode: true, coachBrief: true, coachBriefGate: false, coachTabsV2: true, romanChat: true };
const mockTeam = { role: 'head_coach', hasSubCoaches: true };
jest.mock('../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => mockTeam }));
jest.mock('../../theme/ThemeProvider', () => ({
  useTheme: () => ({ semanticColors: jest.requireActual('../../theme/tokens').lightTokens, colors: new Proxy({}, { get: () => '#000000' }) }),
}));
// UI-4: the real lookup reads one client, Sam, with one unread message (its Needs you action is Reply).
jest.mock('../../services/api', () => ({ coachApi: {
  getUnreadCounts: async () => ({ data: { total: 0, by_client: { 'client-1': 1 } } }),
  getClients: async (status: string) => ({ data: status === 'archived' ? [] : [{ id: 'client-1', name: 'Sam', email: 's@example.com', created_at: '2026-01-01T00:00:00.000Z' }] }),
} }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: {} }) })); // the UI-4 peek sheet's reads
jest.mock('../../hooks/useMacros', () => ({ useCurrentMacrosForClient: () => ({ isSuccess: false }) }));
jest.mock('../../services/notificationsApi', () => ({ fetchUnreadCount: async () => 0 }));
const mockCommandCenter = { __USING_MOCK_DATA: true };
jest.mock('../../services/commandCenterApi', () => Object.assign(mockCommandCenter, { isPinnedAlert: jest.requireActual('../../services/commandCenterApi').isPinnedAlert }));
jest.mock('../../components/NotificationBadge', () => () => null);
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({
  withNonP2PPurchaseGate: (screen: unknown) => screen,
}));
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name }: { name: string }) =>
    require('react').createElement(require('react-native').Text, { testID: name }, name),
}));

const navSource = fs.readFileSync(path.join(__dirname, '..', 'CoachNavigator.tsx'), 'utf8');
for (const match of navSource.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const modulePath = match[1];
  jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: function Screen() { return <Text>{modulePath}</Text>; } }));
}
// Clients shows whether the navigator offers its Team entry; with the UI-4 lookup on, it is the real ClientLookupScreen.
let mockLookup = false;
function ClientsListProbe() {
  const navigation = useNavigation();
  const team = React.useContext(require('../coachTeamEntry').CoachTeamEntryContext);
  if (!mockLookup) return <Text>{`ClientsList team:${team}`}</Text>;
  const Lookup = require('../../screens/coach/lookup/ClientLookupScreen').default;
  return <Lookup navigation={navigation} />;
}
jest.doMock('../../screens/coach/ClientsListScreen', () => ({ __esModule: true, default: ClientsListProbe }));
// COACHTABS-NAV: the inbox, a client's file and a chat open the next screen the way the real ones do.
function probe(label: string, go: (navigation: NavigationProp<ParamListBase>) => void) {
  return function Probe() {
    const navigation = useNavigation<NavigationProp<ParamListBase>>();
    return <Text onPress={() => go(navigation)}>{label}</Text>;
  };
}
const CHAT = { clientId: 'client-1', clientName: 'Sam' };
type Tap = (navigation: NavigationProp<ParamListBase>) => void;
const chatTap: Tap = (n) => require('../coachInbox').openInboxChat(n, CHAT.clientId, CHAT.clientName);
let inboxTap = chatTap; // the inbox's chat row; the header-entry rows swap in Broadcasts or Community reports
// CHATS-MESSAGES: the daily brief's unread-reply row opens the real actionTarget, as CoachBriefScreen does.
const briefTap: Tap = (n) => {
  const item = { type: 'message_unread', client_id: CHAT.clientId, client_name: CHAT.clientName, detail: 'd', priority: 1 };
  require('../coachInbox').openTarget(n, jest.requireActual('../../screens/coach/CoachBriefScreen').actionTarget(item));
};
const PROBES: [string, Tap][] = [
  ['MessagesScreen', (n) => inboxTap(n)],
  ['command-center/CommandCenterScreen', chatTap], // Overview's reply rows and its Inbox (openThread)
  ['money/MoneyScreen', chatTap], // Message on an attention row
  ['money/MoneyChargeScreen', chatTap], // Message <client> on a charge
  ['CoachBriefScreen', briefTap],
  ['CoachSafetyAlertScreen', chatTap], // SAFETY-CHAT-ROUTE: Message {first} on a safety alert
  ['ClientInsightScreen', chatTap], // and Send check-in on a weekly insight (both in Clients)
];
for (const [name, go] of PROBES) {
  jest.doMock(`../../screens/coach/${name}`, () => ({ __esModule: true, default: probe(`../screens/coach/${name}`, go) }));
}
// SAFETY-CARD, #CARD-MESSAGE-DEST: a client's file also opens the chat from its two Message {first} buttons (pinned, and
// on the safety card), with openInboxChat as ClientDetailScreen.tsx does.
const FileProbe = probe('../screens/coach/ClientDetailScreen', (n) => n.navigate('ClientMessages', CHAT));
const CardProbe = probe('safety card Message', chatTap);
jest.doMock('../../screens/coach/ClientDetailScreen', () => ({ __esModule: true, default: function Screen() { return <><FileProbe /><CardProbe /></>; } }));
// The chat opens its contact page and keeps unsent text through the hook ClientMessagesScreen.tsx uses (Sol B1,
// COACH-CHAT-KEEP); "Sent" clears the box the way each sent branch of its handleSend does (setInputText('')).
jest.doMock('../../screens/coach/ClientMessagesScreen', () => ({
  __esModule: true,
  default: function ChatProbe() {
    const navigation = useNavigation<NavigationProp<ParamListBase>>();
    const { clientId, initialDraft } = useRoute().params as { clientId: string; initialDraft?: string };
    const [text, setText] = require('../coachInbox').useUnsentReply(clientId, initialDraft);
    const contact = () => navigation.navigate('ContactView', { contactId: CHAT.clientId, displayName: CHAT.clientName });
    return (
      <>
        <Text onPress={contact}>../screens/coach/ClientMessagesScreen</Text>
        <TextInput accessibilityLabel="Message text" value={text} onChangeText={setText} />
        <Text onPress={() => setText('')}>Sent</Text>
      </>
    );
  },
}));
// The broadcast composer guards unsent text the way BroadcastComposerScreen.tsx:88 does (usePreventRemove).
let mockUnsent = false;
const mockDiscardAsk = jest.fn();
jest.doMock('../../screens/coach/broadcasts/BroadcastComposerScreen', () => ({
  __esModule: true,
  default: function ComposerProbe() {
    require('@react-navigation/native').usePreventRemove(mockUnsent, mockDiscardAsk);
    return <Text>composer</Text>;
  },
}));
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
for (const name of ['ProgramsStackNavigator', 'CoachCommunityNavigator']) {
  jest.doMock(`../${name}`, () => ({ __esModule: true, default: function Screen() { return <Text>{name}</Text>; } }));
}
const CoachNavigator = require('../CoachNavigator').default;
const { HapticService } = require('../../ui/haptics/haptics.service');
const { COACH_PUSH_ROUTES, resolvePushTarget, attachPushNavigator, setPushSession, routePushTap } = require('../../services/pushTapRouter');

const ref = createNavigationContainerRef<ParamListBase>();
const mount = () => render(<NavigationContainer ref={ref}><CoachNavigator /></NavigationContainer>);
const focusedTab = () => ref.getRootState().routes[ref.getRootState().index].name;
const tabName = (label: string, at: number) => `${label}, tab, ${at} of 6`;
const originalOS = Platform.OS;

beforeEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  mockFlags.coachTabsV2 = true;
  mockFlags.coachBriefGate = false;
  mockCommandCenter.__USING_MOCK_DATA = true;
  mockTeam.hasSubCoaches = true;
  HapticService.selection.mockClear();
  inboxTap = chatTap;
  mockUnsent = false;
  mockLookup = false;
  require('../../utils/authEvents').authEvents.emit('logout'); // no kept reply carries from one test to the next
});
afterAll(() => Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS }));

const SIX = [
  ['Overview', 'grid-outline', '../screens/coach/command-center/CommandCenterScreen'],
  ['Programs', 'barbell-outline', 'ProgramsStackNavigator'],
  ['Money', 'logo-usd', '../screens/coach/money/MoneyScreen'],
  ['Calendar', 'calendar-outline', '../screens/coach/CoachBookingInboxScreen'],
  ['Messages', 'chatbubble-outline', '../screens/coach/MessagesScreen'],
  ['Clients', 'people-outline', 'ClientsList team:true'],
] as const;

it('flag on: six tabs in the owner order with their icons, labels capped at 110%, the selection haptic and a selected state', async () => {
  const view = await mount();
  expect(view.getAllByRole('tab')).toHaveLength(6);
  for (const [i, [label, icon, destination]] of SIX.entries()) {
    const tab = view.getByRole('tab', { name: tabName(label, i + 1) });
    expect(view.getAllByRole('tab')[i]).toBe(tab);
    expect(within(tab).getAllByTestId(icon).length).toBeGreaterThan(0);
    expect(within(tab).getByText(label).props).toMatchObject({ numberOfLines: 1, maxFontSizeMultiplier: 1.1 });
    await fireEvent.press(tab);
    expect(view.getByRole('tab', { name: tabName(label, i + 1) })).toBeSelected();
    expect(await view.findByText(destination)).toBeTruthy();
  }
  expect(HapticService.selection).toHaveBeenCalledTimes(6);
  for (const gone of ['Settings', 'Community', 'Team', 'Templates']) expect(view.queryByRole('tab', { name: new RegExp(`^${gone}`) })).toBeNull();
});

it('flag off: the bar is today\'s, with no Money or Calendar route and no Team entry in Clients', async () => {
  mockFlags.coachTabsV2 = false;
  const view = await mount();
  const tabs = view.getAllByRole('tab');
  expect(tabs).toHaveLength(7);
  for (const [i, n] of ['Overview', 'Clients', 'Programs', 'Messages', 'Team', 'Community', 'Settings'].entries()) {
    expect(view.getByRole('tab', { name: `${n}, tab, ${i + 1} of 7` })).toBe(tabs[i]);
  }
  expect(ref.getRootState().routeNames).not.toContain('MoneyStack');
  expect(ref.getRootState().routeNames).not.toContain('CalendarStack');
  expect(view.getByText('Clients').props.maxFontSizeMultiplier).toBe(1.3);
  await fireEvent.press(view.getByRole('tab', { name: 'Clients, tab, 2 of 7' }));
  expect(await view.findByText('ClientsList team:false')).toBeTruthy();
});

it('flag on: a coach without Team Mode has no Team route and no Team entry', async () => {
  mockTeam.hasSubCoaches = false;
  const view = await mount();
  expect(ref.getRootState().routeNames).not.toContain('TeamStack');
  await fireEvent.press(view.getByRole('tab', { name: tabName('Clients', 6) }));
  expect(await view.findByText('ClientsList team:false')).toBeTruthy();
});

it.each([
  ['SettingsStack', 'Overview', 1, 'CommandCenter'],
  ['CommunityStack', 'Messages', 5, 'Messages'],
  ['TeamStack', 'Clients', 6, 'ClientsStack'],
])('flag on: while %s is open %s stays selected, Back returns to the last tab and a tap on %s goes back to it', async (entry, label, at, tab) => {
  const view = await mount();
  await act(async () => ref.navigate('CalendarStack'));
  await act(async () => ref.navigate(entry));
  expect(focusedTab()).toBe(entry);
  expect(view.getByRole('tab', { name: tabName(label, at) })).toBeSelected();
  await act(async () => ref.goBack());
  expect(focusedTab()).toBe('CalendarStack');
  await act(async () => ref.navigate(entry));
  await fireEvent.press(view.getByRole('tab', { name: tabName(label, at) }));
  expect(focusedTab()).toBe(tab);
  expect(HapticService.selection).toHaveBeenCalledTimes(1);
});

it('flag on: the Calendar gear opens Hours and rules with Back to the inbox', async () => {
  const view = await mount();
  await fireEvent.press(view.getByRole('tab', { name: tabName('Calendar', 4) }));
  await fireEvent.press(view.getByLabelText('Hours and rules'));
  expect(HapticService.softImpact).toHaveBeenCalled();
  expect(ref.getCurrentRoute()?.name).toBe('CoachHours');
  await act(async () => ref.goBack());
  expect(ref.getCurrentRoute()?.name).toBe('CoachBookingInbox');
});

const SETTINGS = ['SettingsHome', 'SupportInbox', 'CreditPackCheckout', 'CoachBrief', 'CoachSetup', 'CoachPackagesList', 'CoachMoney'];
const CLIENTS = [
  'CoachBook', 'CallPage',
  'ClientsList', 'ClientDetail', 'ClientFood', 'ClientMessages', 'InviteCodes', 'CoachSafetyAlert', 'ClientConsultation',
  'NotificationCenter', 'NotificationPreferences', 'FeaturedCoachEditor', 'CoachWorkoutBuilder', 'CoachInvites', 'BulkInvite',
  'CoachCommunityModeration', 'CoachBroadcasts', 'CoachBookingInbox', 'CoachAvailabilityEditor', 'CoachBookingOptions',
  'CoachAppointmentTypes', 'CoachTimeOff', 'SelectClients', 'SeveralActions', 'AskCheckIn', 'CoachBroadcastComposer',
  'SeveralChoose', 'ProgramAssign', 'MealPlanAssign', 'GiveWorkout', 'SeveralGiven', 'CoachSession',
];
const CALENDAR = ['CoachBook', 'CallPage', 'CoachBookingInbox', 'CoachSession', 'CoachHours', 'CoachAvailabilityEditor', 'CoachBookingOptions', 'CoachAppointmentTypes', 'CoachTimeOff'];
type Target = [root: string, screen?: string];
const NEW_TABS: Target[] = [['MoneyStack'], ['MoneyStack', 'CoachMoney'], ['CalendarStack'], ...CALENDAR.map((s): Target => ['CalendarStack', s])];
const targets = (on: boolean): Target[] => [
  ...SETTINGS.map((s): Target => ['SettingsStack', s]),
  ...CLIENTS.map((s): Target => ['ClientsStack', s]),
  ...['SettingsStack', 'ClientsStack', 'CommandCenter', 'Templates', 'Messages', 'TeamStack', 'CommunityStack'].map((r): Target => [r]),
  ...(on ? NEW_TABS : []),
  ...Object.keys(COACH_PUSH_ROUTES).map((key): Target => {
    const t = resolvePushTarget('coach', key);
    return [t.root, t.screen];
  }),
];

it.each([true, false])('coachTabsV2 %s: every navigate() and push target lands on its tab and screen', async (on) => {
  mockFlags.coachTabsV2 = on;
  await mount();
  for (const [root, screen] of targets(on)) {
    await act(async () => ref.navigate(root, screen ? { screen, params: {}, initial: false } : undefined));
    // Community is a stand-in without pages here: read the page it was asked for (pushTapStack proves it on the real stack).
    const here = ref.getCurrentRoute();
    const page = here?.name === 'CommunityStack' ? (here.params as { screen?: string } | undefined)?.screen : here?.name;
    const landed = { root, screen, tab: focusedTab(), route: screen && page };
    expect(landed).toEqual({ root, screen, tab: root, route: screen });
  }
});

// HIDDEN-OUT-M: pages no row opens are not registered, so an old notice or a saved route that names one opens a page that is there.
const OUT: Target[] = [
  ...['BothPillars', 'Billing', 'AdminControlRoom', 'ImportData'].map((s): Target => ['SettingsStack', s]),
  ...['Dashboard', 'ClientRiskDetail', 'RiskBoard', 'BloodworkReviewQueue'].map((s): Target => ['ClientsStack', s]),
];
it.each(OUT)('%s > %s: not registered; a notice lands on Notifications, a saved route on the first page of its tab', async (root, screen) => {
  Object.assign(mockFlags, { extensionImport: true, adminControlRoom: true }); // as the store build has the import, and a developer's the room
  await mount();
  await act(async () => ref.navigate(root, { screen: screen as string, params: {}, initial: false }));
  expect([focusedTab(), ref.getCurrentRoute()?.name]).toEqual([root, ROOTS[root]]);
  expect(ref.getRootState().routes.find((r) => r.name === root)?.state?.routeNames).not.toContain(screen);
  await act(async () => ref.navigate('Messages'));
  await act(async () => {
    attachPushNavigator(ref);
    setPushSession({ kind: 'app', userId: 'coach-1', role: 'coach' });
    routePushTap(screen, { clientId: 'client-1' }, `old-${screen}`);
  });
  expect([focusedTab(), ref.getCurrentRoute()?.name]).toEqual(['ClientsStack', 'NotificationCenter']);
});

// COACHTABS-CLIENTS-ROOT: Clients is a tab and, with the six tabs, coaches land on Overview, so Clients is not open
// yet. Every jump into a Clients screen must still open on top of the client list: Back and the Clients tab land on it.
// Rows: every navigate('ClientsStack', { screen }) in src (read here, so new ones join), sent with no `initial`, and
// every coach push into Clients through the real push router. Each row is a fresh launch, then Messages, then the jump.
// Flag off (real coaches land on Clients) behaves the same as today.
const SRC = path.join(__dirname, '..', '..');
const SOURCES = fs.readdirSync(SRC, { encoding: 'utf8', recursive: true })
  .filter((file) => /\.tsx?$/.test(file) && inBuild.has(`src/${file.split(path.sep).join('/')}`)) // HIDDEN-OUT-M: a page out of the build has no jump
  .map((file) => [path.basename(file), fs.readFileSync(path.join(SRC, file), 'utf8')] as const);
const jumps = new Map<string, string>();
for (const [file, source] of SOURCES) {
  for (const [, screen] of source.matchAll(/navigate\(\s*["']ClientsStack["'],\s*\{\s*screen:\s*["'](\w+)["']/g)) {
    if (screen !== 'ClientsList') jumps.set(`${file} > ${screen}`, screen);
  }
}
const intoClients = (on: boolean) => {
  mockFlags.coachTabsV2 = on;
  const pushes = Object.keys(COACH_PUSH_ROUTES).filter((key) => resolvePushTarget('coach', key).root === 'ClientsStack');
  return [
    ...[...jumps].map(([entry, screen]) => [on, entry, screen, undefined] as const),
    ...pushes.map((key) => [on, `push ${key}`, resolvePushTarget('coach', key).screen as string, key] as const),
  ];
};

it.each([...intoClients(true), ...intoClients(false)])('coachTabsV2 %s: %s opens on top of the client list; Back and the Clients tab land on it', async (on, _entry, screen, push) => {
  mockFlags.coachTabsV2 = on;
  mockCommandCenter.__USING_MOCK_DATA = false; // what ships
  const view = await mount();
  expect(focusedTab()).toBe(on ? 'CommandCenter' : 'ClientsStack');
  await act(async () => ref.navigate('Messages'));
  await act(async () => {
    if (!push) return ref.navigate('ClientsStack', { screen, params: { clientId: 'client-1', clientName: 'Sam' } });
    attachPushNavigator(ref);
    setPushSession({ kind: 'app', userId: 'coach-1', role: 'coach' });
    routePushTap(push, { clientId: 'client-1' });
  });
  const clientsStack = () => ref.getRootState().routes.find((r) => r.name === 'ClientsStack')?.state?.routes.map((r) => r.name);
  expect([focusedTab(), clientsStack()]).toEqual(['ClientsStack', ['ClientsList', screen]]);
  await act(async () => ref.goBack());
  expect([focusedTab(), ref.getCurrentRoute()?.name]).toEqual(['ClientsStack', 'ClientsList']);
  await act(async () => ref.navigate('Messages'));
  await fireEvent.press(view.getByRole('tab', { name: /^Clients, tab/ }));
  expect([focusedTab(), ref.getCurrentRoute()?.name]).toEqual(['ClientsStack', 'ClientsList']);
});

// COACH-CHAT-BACK (owner op 1: "Chats get their own place in the Messages tab, like any inbox"). The inbox probe
// opens a chat with the real `openInboxChat` both inboxes use; a client's file opens it the way ClientDetail does.
const stackOf = (tab: string) => ref.getRootState().routes.find((r) => r.name === tab)?.state?.routes.map((r) => r.name);
const MESSAGES_TAB = tabName('Messages', 5);
/** COACH-CHAT-BOX-M: how many tabs the bar shows: none in a client's chat that lies over another page. */
const onBar = (view: Awaited<ReturnType<typeof mount>>) => view.queryAllByRole('tab').length;

it('flag on: a chat opened from Messages opens in Messages; Back (also from its contact page) and the Messages tab return to the inbox', async () => {
  mockCommandCenter.__USING_MOCK_DATA = false; // what ships: the coach lands on Overview
  const view = await mount();
  await fireEvent.press(view.getByRole('tab', { name: MESSAGES_TAB }));
  await fireEvent.press(view.getByText('../screens/coach/MessagesScreen'));
  expect([focusedTab(), stackOf('Messages'), stackOf('ClientsStack')]).toEqual(['Messages', ['MessagesInbox', 'ClientMessages'], ['ClientsList']]);
  expect(onBar(view)).toBe(0);
  await fireEvent.press(view.getByText('../screens/coach/ClientMessagesScreen'));
  expect([stackOf('Messages'), onBar(view)]).toEqual([['MessagesInbox', 'ClientMessages', 'ContactView'], 6]);
  expect(view.getByRole('tab', { name: MESSAGES_TAB })).toBeSelected();
  await act(async () => ref.goBack());
  expect([ref.getCurrentRoute()?.name, onBar(view)]).toEqual(['ClientMessages', 0]);
  await act(async () => ref.goBack());
  expect([focusedTab(), ref.getCurrentRoute()?.name, onBar(view)]).toEqual(['Messages', 'MessagesInbox', 6]);
  await fireEvent.press(view.getByText('../screens/coach/MessagesScreen'));
  await fireEvent.press(view.getByText('../screens/coach/ClientMessagesScreen'));
  await fireEvent.press(view.getByRole('tab', { name: MESSAGES_TAB }));
  await waitFor(() => expect([focusedTab(), ref.getCurrentRoute()?.name]).toEqual(['Messages', 'MessagesInbox']));
});

it("flag on: a chat opened from a client's file stays in Clients; Back returns to the file", async () => {
  const view = await mount();
  await act(async () => ref.navigate('ClientsStack', { screen: 'ClientDetail', params: CHAT }));
  await fireEvent.press(view.getByText('../screens/coach/ClientDetailScreen'));
  expect([focusedTab(), stackOf('ClientsStack'), stackOf('Messages')]).toEqual(['ClientsStack', ['ClientsList', 'ClientDetail', 'ClientMessages'], undefined]);
  expect(onBar(view)).toBe(0);
  await act(async () => ref.goBack());
  expect([focusedTab(), ref.getCurrentRoute()?.name, onBar(view)]).toEqual(['ClientsStack', 'ClientDetail', 6]);
});

it('COACH-CHAT-BOX-M: a chat that is the first page of Messages has no page to go back to: the bar stays, with Messages selected', async () => {
  const view = await mount();
  await act(async () => ref.navigate('Messages', { screen: 'ClientMessages', params: CHAT }));
  expect([stackOf('Messages'), onBar(view)]).toEqual([['ClientMessages'], 6]);
  expect(view.getByRole('tab', { name: MESSAGES_TAB })).toBeSelected();
});

it.each([true, false])("coachTabsV2 %s: Message on a client file's safety card opens the chat in Messages over the inbox, the file kept in Clients (off: over the file); Back lands there", async (on) => {
  mockFlags.coachTabsV2 = on;
  mockCommandCenter.__USING_MOCK_DATA = false; // what ships
  const view = await mount();
  await act(async () => ref.navigate('ClientsStack', { screen: 'ClientDetail', params: CHAT }));
  await fireEvent.press(view.getByText('safety card Message'));
  const [stacks, back] = on
    ? [['Messages', ['MessagesInbox', 'ClientMessages'], ['ClientsList', 'ClientDetail']], ['Messages', 'MessagesInbox']]
    : [['ClientsStack', undefined, ['ClientsList', 'ClientDetail', 'ClientMessages']], ['ClientsStack', 'ClientDetail']];
  expect([focusedTab(), stackOf('Messages'), stackOf('ClientsStack')]).toEqual(stacks);
  expect(ref.getCurrentRoute()?.params).toEqual(CHAT);
  await act(async () => ref.goBack());
  expect([focusedTab(), ref.getCurrentRoute()?.name]).toEqual(back);
});

// SAFETY-CHAT-ROUTE (#CARD-MESSAGE-DEST op 1): the same from a safety alert (as Overview's Actions or its push opens it)
// and a weekly insight. Back lands on the inbox, then on the alert or insight, kept in Clients.
it.each([true, false].flatMap((on) => [[on, 'CoachSafetyAlert'], [on, 'ClientInsight']] as const))(
  'coachTabsV2 %s: a chat from %s opens in Messages over the inbox, the screen kept in Clients (off: over it); Back lands there',
  async (on, screen) => {
    mockFlags.coachTabsV2 = on;
    mockCommandCenter.__USING_MOCK_DATA = false; // what ships
    const view = await mount();
    await act(async () => ref.navigate('ClientsStack', { screen, params: CHAT, initial: false }));
    await fireEvent.press(view.getByText(`../screens/coach/${screen}Screen`));
    expect([focusedTab(), stackOf('Messages'), stackOf('ClientsStack'), ref.getCurrentRoute()?.params]).toEqual(on
      ? ['Messages', ['MessagesInbox', 'ClientMessages'], ['ClientsList', screen], CHAT]
      : ['ClientsStack', undefined, ['ClientsList', screen, 'ClientMessages'], CHAT]);
    await act(async () => ref.goBack());
    expect([focusedTab(), ref.getCurrentRoute()?.name]).toEqual(on ? ['Messages', 'MessagesInbox'] : ['ClientsStack', screen]);
    if (!on) return;
    await act(async () => ref.goBack());
    expect([focusedTab(), ref.getCurrentRoute()?.name]).toEqual(['ClientsStack', screen]);
  },
);

it("flag off: Messages is today's single screen; its chat opens in Clients and Back lands on the client list", async () => {
  mockFlags.coachTabsV2 = false;
  mockCommandCenter.__USING_MOCK_DATA = false;
  const view = await mount();
  await fireEvent.press(view.getByRole('tab', { name: 'Messages, tab, 4 of 7' }));
  await fireEvent.press(view.getByText('../screens/coach/MessagesScreen'));
  expect([focusedTab(), stackOf('ClientsStack'), stackOf('Messages')]).toEqual(['ClientsStack', ['ClientsList', 'ClientMessages'], undefined]);
  await act(async () => ref.goBack());
  expect([focusedTab(), ref.getCurrentRoute()?.name]).toEqual(['ClientsStack', 'ClientsList']);
});

it.each([true, false].flatMap((on) => [[on, 'CoachBroadcasts', 'CoachBroadcastComposer'], [on, 'CoachCommunityModeration', 'CoachCommunityPostDetail']] as const))(
  'coachTabsV2 %s: the Messages header opens %s (then %s) where Back returns to the inbox, or off to the client list as today', async (on, screen, next) => {
    mockFlags.coachTabsV2 = on;
    mockCommandCenter.__USING_MOCK_DATA = false;
    inboxTap = (n) => require('../coachInbox').openInboxScreen(n, screen);
    const [tab, root] = on ? ['Messages', 'MessagesInbox'] : ['ClientsStack', 'ClientsList'];
    const view = await mount();
    await fireEvent.press(view.getByRole('tab', { name: on ? MESSAGES_TAB : 'Messages, tab, 4 of 7' }));
    await fireEvent.press(view.getByText('../screens/coach/MessagesScreen'));
    await act(async () => ref.navigate(next, { postId: 'post-1' }));
    expect([focusedTab(), stackOf(tab)]).toEqual([tab, [root, screen, next]]);
    await act(async () => ref.goBack());
    await act(async () => ref.goBack());
    expect([focusedTab(), ref.getCurrentRoute()?.name]).toEqual([tab, root]);
  });

// COACHTABS-NAV (LO-773 N4 and the jumps into Settings). Rows: every navigate('<tab>Stack', { screen, ... }) in src
// that opens Settings or a tab's root, read here with its own `initial` / `pop` (comments skipped), so new calls join;
// and every coach push into Settings or to a tab's root through the real push router. Each row is a fresh launch.
// Into Settings: Settings home stays beneath, so Back lands on it. To a root: back to the one already open, never a
// second copy over the screen above it.
const ROOTS: Record<string, string> = {
  ClientsStack: 'ClientsList', SettingsStack: 'SettingsHome', MoneyStack: 'CoachMoney', CalendarStack: 'CoachBookingInbox', Messages: 'MessagesInbox',
};
const ABOVE: Record<string, string> = {
  ClientsStack: 'ClientDetail', SettingsStack: 'CoachPackagesList', MoneyStack: 'CoachPackagesList', CalendarStack: 'CoachHours', Messages: 'ClientMessages',
};
type Jump = { tab: string; screen?: string; initial?: false; pop?: true };
const CALLS = SOURCES.flatMap(([file, source]) =>
  [...source.matchAll(/navigate\(\s*["'](\w+Stack)["'],\s*\{/g)].flatMap((m) => {
    const start = Number(m.index);
    if (/\/\/|^\s*\*/.test(source.slice(source.lastIndexOf('\n', start) + 1, start))) return [];
    let end = start + m[0].length;
    for (let depth = 1; depth > 0 && end < source.length; end += 1) depth += source[end] === '{' ? 1 : source[end] === '}' ? -1 : 0;
    const call = source.slice(start, end);
    const jump: Jump = {
      tab: m[1],
      screen: /screen:\s*["'](\w+)["']/.exec(call)?.[1],
      ...(/initial:\s*false/.test(call) ? { initial: false as const } : {}),
      ...(/pop:\s*true/.test(call) ? { pop: true as const } : {}),
    };
    return [[`${file}:${source.slice(0, start).split('\n').length}`, jump] as const];
  }));
const settingsOrRoot = (j: Jump) => j.screen !== undefined && (j.tab === 'SettingsStack' || j.screen === ROOTS[j.tab]);

it('every navigate() into Settings in src keeps Settings home beneath (`initial: false`), or is Settings home with `pop`', () => {
  const settings = CALLS.filter(([, j]) => j.tab === 'SettingsStack');
  expect(settings.length).toBeGreaterThanOrEqual(10);
  for (const [entry, j] of settings) {
    expect([entry, j.screen === 'SettingsHome' ? j.pop : j.initial]).toEqual([entry, j.screen === 'SettingsHome' ? true : false]);
  }
});

const settingsAndRootJumps = (on: boolean) => {
  mockFlags.coachTabsV2 = on;
  const tabs = on ? Object.keys(ROOTS) : ['ClientsStack', 'SettingsStack'];
  const pushes = Object.keys(COACH_PUSH_ROUTES).filter((key) => {
    const { root, ...t } = resolvePushTarget('coach', key);
    return tabs.includes(root) && settingsOrRoot({ tab: root, ...t });
  });
  return [
    ...CALLS.filter(([, j]) => tabs.includes(j.tab) && settingsOrRoot(j)).map(([entry, j]) => [on, entry, j, undefined] as const),
    ...pushes.map((key) => [on, `push ${key}`, undefined, key] as const),
  ];
};

it.each([...settingsAndRootJumps(true), ...settingsAndRootJumps(false)])('coachTabsV2 %s: %s keeps its tab root beneath, never a second copy', async (on, _entry, call, push) => {
  mockFlags.coachTabsV2 = on;
  mockCommandCenter.__USING_MOCK_DATA = false; // what ships
  const j: Jump = push ? (({ root, ...t }) => ({ tab: root, ...t }))(resolvePushTarget('coach', push)) : (call as Jump);
  const root = ROOTS[j.tab];
  const toRoot = j.screen === root;
  await mount();
  if (toRoot) await act(async () => ref.navigate(j.tab, { screen: ABOVE[j.tab], params: CHAT, initial: false }));
  if (toRoot) expect(stackOf(j.tab)).toEqual([root, ABOVE[j.tab]]);
  await act(async () => ref.navigate('Templates'));
  await act(async () => {
    if (!push) return ref.navigate(j.tab, { screen: j.screen, params: {}, ...(j.initial === false ? { initial: false } : {}), ...(j.pop ? { pop: true } : {}) });
    attachPushNavigator(ref);
    setPushSession({ kind: 'app', userId: 'coach-1', role: 'coach' });
    routePushTap(push);
  });
  expect([focusedTab(), stackOf(j.tab)]).toEqual([j.tab, toRoot ? [root] : [root, j.screen]]);
  if (toRoot) return;
  await act(async () => ref.goBack());
  expect([focusedTab(), ref.getCurrentRoute()?.name]).toEqual([j.tab, root]);
});

// CHATS-MESSAGES (LO-NAV N3 on m#780; owner COACH-CHAT-BACK op 1): a chat opened from Overview, Money, a charge or the
// daily brief opens like an inbox chat. Flag on: in Messages over the inbox, with Messages selected; Back lands on the
// inbox, then on where the coach was. Off: in Clients over the list, as today. Each row is a fresh launch; flag on, the
// outside entries also run with every Messages child left open (Sol B1): it closes, the same inbox stays right beneath
// and the chat is a fresh one (never the other client's).
const OTHER = { clientId: 'client-2', clientName: 'Ben' };
const LEFT_OPEN: Record<string, [string, object][]> = {
  nothing: [],
  'a chat and its contact page': [['ClientMessages', OTHER], ['ContactView', { contactId: OTHER.clientId, displayName: OTHER.clientName }]],
  'Broadcasts and a new broadcast': [['CoachBroadcasts', {}], ['CoachBroadcastComposer', {}]],
  'Community reports and a reported post': [['CoachCommunityModeration', {}], ['CoachCommunityPostDetail', { postId: 'post-1' }]],
};
const messagesKeys = () => ref.getRootState().routes.find((r) => r.name === 'Messages')?.state?.routes.map((r) => r.key) ?? [];
const ENTRIES: [probe: string, on: Target, off: Target][] = [
  ['MessagesScreen', ['Messages'], ['Messages']],
  ['command-center/CommandCenterScreen', ['CommandCenter'], ['CommandCenter']],
  ['money/MoneyScreen', ['MoneyStack'], ['SettingsStack', 'CoachMoney']],
  ['money/MoneyChargeScreen', ['MoneyStack', 'CoachMoneyCharge'], ['SettingsStack', 'CoachMoneyCharge']],
  ['CoachBriefScreen', ['SettingsStack', 'CoachBrief'], ['SettingsStack', 'CoachBrief']],
];

it.each([
  ...[true, false].flatMap((on) => ENTRIES.map(([probe, home, homeOff]) => [on, probe, 'nothing', on ? home : homeOff] as const)),
  ...Object.keys(LEFT_OPEN).slice(1).flatMap((left) => ENTRIES.slice(1).map(([probe, home]) => [true, probe, left, home] as const)),
])('coachTabsV2 %s: a chat from %s (left open in Messages: %s) opens over the inbox (off: the list); Back lands there', async (on, probe, left, [tab, screen]) => {
  mockFlags.coachTabsV2 = on;
  mockCommandCenter.__USING_MOCK_DATA = false; // what ships
  const view = await mount();
  const opened = LEFT_OPEN[left];
  for (const [name, params] of opened) await act(async () => ref.navigate('Messages', { screen: name, params, initial: false }));
  if (opened.length) expect(stackOf('Messages')).toEqual(['MessagesInbox', ...opened.map(([name]) => name)]);
  const before = messagesKeys();
  await act(async () => ref.navigate(tab, screen ? { screen, params: {}, initial: false } : undefined));
  await fireEvent.press(view.getByText(`../screens/coach/${probe}`));
  const [chatTab, root] = on ? ['Messages', 'MessagesInbox'] : ['ClientsStack', 'ClientsList'];
  expect([focusedTab(), stackOf(chatTab), ref.getCurrentRoute()?.params]).toEqual([chatTab, [root, 'ClientMessages'], CHAT]);
  if (opened.length) expect([messagesKeys()[0], before.includes(messagesKeys()[1])]).toEqual([before[0], false]);
  expect(onBar(view)).toBe(0);
  await act(async () => ref.goBack());
  expect([focusedTab(), ref.getCurrentRoute()?.name]).toEqual([chatTab, root]);
  expect(view.getByRole('tab', { name: on ? MESSAGES_TAB : /^Clients, tab/ })).toBeSelected();
  if (!on || tab === 'Messages') return;
  await act(async () => ref.goBack());
  expect([focusedTab(), ref.getCurrentRoute()?.name]).toEqual([tab, screen ?? ROOTS[tab] ?? tab]);
});

it.each(ENTRIES.slice(1))('flag on: an unsent broadcast left open in Messages asks before a chat from %s closes it', async (probe, [tab, screen]) => {
  mockUnsent = true;
  mockDiscardAsk.mockClear();
  const view = await mount();
  await act(async () => ref.navigate('Messages', { screen: 'CoachBroadcasts', initial: false }));
  await act(async () => ref.navigate('Messages', { screen: 'CoachBroadcastComposer' }));
  await act(async () => ref.navigate(tab, screen ? { screen, params: {}, initial: false } : undefined));
  await fireEvent.press(view.getByText(`../screens/coach/${probe}`));
  expect(mockDiscardAsk).toHaveBeenCalledTimes(1); // Keep editing: nothing closes and Messages opens on the composer
  expect([focusedTab(), stackOf('Messages')]).toEqual(['Messages', ['MessagesInbox', 'CoachBroadcasts', 'CoachBroadcastComposer']]);
  await act(async () => ref.dispatch(mockDiscardAsk.mock.calls[0][0].data.action)); // Discard: the chat on the inbox
  expect([stackOf('Messages'), ref.getCurrentRoute()?.params]).toEqual([['MessagesInbox', 'ClientMessages'], CHAT]);
});

// CHAT-DISCARD (owner 10-21, op 1): a chat from outside opens straight away over a chat left open in Messages with
// unsent text (this client's, another's, or another's under its contact page); nothing asks. The left chat keeps its
// text, and the new chat shows only its own client's kept text.
const DRAFTS = [[CHAT.clientName, CHAT, false], [OTHER.clientName, OTHER, false], [`${OTHER.clientName} under the contact page`, OTHER, true]] as const;
it.each(ENTRIES.slice(1).flatMap(([probe, home]) => DRAFTS.map(([name, left, contact]) => [probe, name, left, contact, home] as const)))(
  'flag on: a chat from %s opens without asking over a chat left open in Messages with unsent text (left open: %s), which keeps it',
  async (probe, _name, left, contact, [tab, screen]) => {
    const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const view = await mount();
    await act(async () => ref.navigate('Messages', { screen: 'ClientMessages', params: left, initial: false }));
    await fireEvent.changeText(view.getByLabelText('Message text'), 'See you at six');
    const page = { contactId: left.clientId, displayName: left.clientName };
    if (contact) await act(async () => ref.navigate('Messages', { screen: 'ContactView', params: page }));
    const kept = messagesKeys();
    await act(async () => ref.navigate(tab, screen ? { screen, params: {}, initial: false } : undefined));
    await fireEvent.press(view.getByText(`../screens/coach/${probe}`));
    expect(ask).not.toHaveBeenCalled();
    expect([stackOf('Messages'), messagesKeys()[0], kept.includes(messagesKeys()[1]), ref.getCurrentRoute()?.params])
      .toEqual([['MessagesInbox', 'ClientMessages'], kept[0], false, CHAT]);
    expect(view.getByLabelText('Message text').props.value).toBe(left === CHAT ? 'See you at six' : '');
    await act(async () => ref.goBack());
    await act(async () => ref.navigate('Messages', { screen: 'ClientMessages', params: left, initial: false }));
    expect(view.getByLabelText('Message text').props.value).toBe('See you at six'); // the left chat opens with it
    ask.mockRestore();
  },
);

// COACH-CHAT-KEEP (LO-W2M C1 on m#840): a reply typed and not sent stays with its own client's chat when the chat
// closes without asking (Back, a message push or tgp://messages opening the inbox), and is back in the box when that
// chat opens again. Never in another client's chat; sending it or signing out removes it (CHAT-DISCARD: nothing asks).
const box = (view: Awaited<ReturnType<typeof render>>) => view.getByLabelText('Message text').props.value;
const openChat = (params: object) => act(async () => ref.navigate('Messages', { screen: 'ClientMessages', params, initial: false }));
const pushTap = () => {
  attachPushNavigator(ref);
  setPushSession({ kind: 'app', userId: 'coach-1', role: 'coach' });
};

it('flag on: Back from a chat with unsent text goes straight back; the text stays with that chat, never another', async () => {
  const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const view = await mount();
  await openChat(CHAT);
  await fireEvent.changeText(view.getByLabelText('Message text'), 'See you at six');
  await act(async () => ref.goBack());
  expect([ask.mock.calls.length, focusedTab(), stackOf('Messages')]).toEqual([0, 'Messages', ['MessagesInbox']]);
  await openChat(OTHER);
  expect(box(view)).toBe('');
  await fireEvent.changeText(view.getByLabelText('Message text'), 'Ben, your plan is in');
  await act(async () => ref.goBack());
  await fireEvent.press(view.getByText('../screens/coach/MessagesScreen')); // the inbox row
  expect([ref.getCurrentRoute()?.params, box(view)]).toEqual([CHAT, 'See you at six']);
  await act(async () => ref.goBack());
  await openChat(OTHER);
  expect(box(view)).toBe('Ben, your plan is in');
  ask.mockRestore();
});

it.each([
  ['a message push', () => routePushTap('Messages')],
  ['a tgp://messages link', () => routePushTap('NotificationCenter', undefined, undefined, 'tgp://messages')],
])('flag on: %s opens the inbox over a chat with unsent text; that chat opens again with it', async (_name, tap) => {
  const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const view = await mount();
  await openChat(CHAT);
  await fireEvent.changeText(view.getByLabelText('Message text'), 'See you at six');
  await act(async () => ref.navigate('CommandCenter'));
  await act(async () => { pushTap(); tap(); });
  expect([ask.mock.calls.length, focusedTab(), stackOf('Messages')]).toEqual([0, 'Messages', ['MessagesInbox']]);
  await fireEvent.press(view.getByText('../screens/coach/MessagesScreen'));
  expect(box(view)).toBe('See you at six');
  ask.mockRestore();
});

it('flag on: a sent reply leaves the box empty, and the chat opens empty after it', async () => {
  const view = await mount();
  await openChat(CHAT);
  await fireEvent.changeText(view.getByLabelText('Message text'), 'See you at six');
  await fireEvent.press(view.getByText('Sent'));
  expect(box(view)).toBe('');
  await act(async () => ref.goBack());
  await openChat(CHAT);
  expect(box(view)).toBe('');
});

it("flag on: switching clients from outside Messages opens the new client's chat with only its own text", async () => {
  mockCommandCenter.__USING_MOCK_DATA = false; // what ships: the coach lands on Overview
  const view = await mount();
  await openChat(OTHER);
  await fireEvent.changeText(view.getByLabelText('Message text'), 'Ben, your plan is in');
  await act(async () => ref.goBack());
  await act(async () => ref.navigate('CommandCenter'));
  await fireEvent.press(view.getByText('../screens/coach/command-center/CommandCenterScreen')); // Sam's reply row
  expect([stackOf('Messages'), ref.getCurrentRoute()?.params, box(view)]).toEqual([['MessagesInbox', 'ClientMessages'], CHAT, '']);
  await fireEvent.changeText(view.getByLabelText('Message text'), 'See you at six');
  await act(async () => ref.goBack());
  await openChat(OTHER);
  expect(box(view)).toBe('Ben, your plan is in');
  await act(async () => ref.goBack());
  await openChat(CHAT);
  expect(box(view)).toBe('See you at six');
});

it.each(['logout', 'login'])('a %s removes every kept reply', async (event) => {
  const view = await mount();
  await openChat(CHAT);
  await fireEvent.changeText(view.getByLabelText('Message text'), 'See you at six');
  await act(async () => ref.goBack());
  await act(async () => require('../../utils/authEvents').authEvents.emit(event));
  await openChat(CHAT);
  expect(box(view)).toBe('');
});

it('flag off: Back from a chat in Clients keeps the text too (CHAT-DISCARD: every chat)', async () => {
  mockFlags.coachTabsV2 = false;
  const view = await mount();
  await act(async () => ref.navigate('ClientsStack', { screen: 'ClientMessages', params: CHAT, initial: false }));
  await fireEvent.changeText(view.getByLabelText('Message text'), 'See you at six');
  await act(async () => ref.goBack());
  await act(async () => ref.navigate('ClientsStack', { screen: 'ClientMessages', params: CHAT, initial: false }));
  expect(box(view)).toBe('See you at six');
});

it('the real chat keeps its reply box through the same hook, and every sent branch clears it', () => {
  const chat = SOURCES.find(([file]) => file === 'ClientMessagesScreen.tsx')?.[1] ?? '';
  expect(chat).toMatch(/^ {2}const \[inputText, setInputText, sendKey\] = useUnsentReply\(clientId, initialDraft\);$/m);
  expect(chat).toMatch(/sendKey\.keyFor\(text\) \?\? newClientMessageId\(\)/); // Sol B1: a failed send's key is kept with its text
  expect(chat).not.toMatch(/unsentRef/);
  expect(chat).not.toMatch(/useState<string>\(initialDraft/);
  const send = chat.slice(chat.indexOf('const handleSend'), chat.indexOf('\n  };\n', chat.indexOf('const handleSend')));
  expect(send.match(/setInputText\(''\)/g)).toHaveLength(3); // v2 sent, v2 taken (2xx contract), legacy sent
});

// UI-4 lookup (#CARD-MESSAGE-ALL, #CHATS-MESSAGES, #COACH-CHAT-BACK): the real lookup and peek sheet in Clients. Needs you
// Reply (Say hello and the row's Message {first} share its handler) and the peek's Message {first} open the chat the inbox
// way; Back lands on the inbox.
const REPLY = ['lookup-act-client-1'];
const PEEK_MESSAGE = ['lookup-row-client-1', 'peek-message'];
it.each([true, false].flatMap((on) => [[on, 'Reply', REPLY], [on, 'the peek Message Sam', PEEK_MESSAGE]] as const))("coachTabsV2 %s: the lookup's %s opens the chat in Messages over the inbox (off: over the lookup); Back lands there", async (on, _path, taps) => {
  mockFlags.coachTabsV2 = on;
  mockLookup = true;
  mockCommandCenter.__USING_MOCK_DATA = false; // what ships
  const view = await mount();
  await fireEvent.press(view.getByRole('tab', { name: /^Clients, tab/ }));
  for (const id of taps) await fireEvent.press(await view.findByTestId(id));
  expect([focusedTab(), stackOf('Messages'), stackOf('ClientsStack'), ref.getCurrentRoute()?.params]).toEqual(on
    ? ['Messages', ['MessagesInbox', 'ClientMessages'], ['ClientsList'], CHAT]
    : ['ClientsStack', undefined, ['ClientsList', 'ClientMessages'], CHAT]);
  expect(onBar(view)).toBe(0);
  await act(async () => ref.goBack());
  expect(view.getByRole('tab', { name: on ? MESSAGES_TAB : /^Clients, tab/ })).toBeSelected();
  expect([focusedTab(), ref.getCurrentRoute()?.name]).toEqual(on ? ['Messages', 'MessagesInbox'] : ['ClientsStack', 'ClientsList']);
});

it.each([['Reply', REPLY], ['peek Message Sam', PEEK_MESSAGE]])("flag on: the lookup's %s opens the chat without asking over another chat left open with unsent text, which keeps it", async (_path, taps) => {
  const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockLookup = true;
  const view = await mount();
  await act(async () => ref.navigate('Messages', { screen: 'ClientMessages', params: OTHER, initial: false }));
  await fireEvent.changeText(view.getByLabelText('Message text'), 'See you at six');
  await act(async () => ref.navigate('ClientsStack')); // a notice: the bar is away in a chat
  for (const id of taps) await fireEvent.press(await view.findByTestId(id));
  expect(ask).not.toHaveBeenCalled();
  expect([stackOf('Messages'), ref.getCurrentRoute()?.params, box(view)]).toEqual([['MessagesInbox', 'ClientMessages'], CHAT, '']);
  await act(async () => ref.goBack());
  await openChat(OTHER);
  expect(box(view)).toBe('See you at six');
  ask.mockRestore();
});

it('every chat opened outside Clients goes through coachInbox.ts, and every file that does is a row above', () => {
  const callers = SOURCES.filter(([file, source]) => file !== 'coachInbox.ts' && /\b(openInboxChat|chatTarget)\(/.test(source));
  // MessagesScreen renders CoachInboxV2; ClientDetailScreen's safety card (SAFETY-CARD), the safety alert and the weekly
  // insight (SAFETY-CHAT-ROUTE) and the UI-4 lookup have their own rows above.
  // The brief's row takes its target from brief/briefActions.ts, which CoachBriefScreen re-exports (BRIEFA).
  // The coach Home's plan-ended list (CHURN-M, home-v11/PlanEnded.tsx) has its Message row in coachPlanEnded.test.tsx.
  // The coach Home's new clients (NEW-CLIENTS, home-v11/NewClients.tsx) have theirs in coachHomeV11.test.tsx.
  // "Message Jordan" after a sent change of one client's day (PLAN-DAY-SEND-M) has its row in clientPlanSend.test.tsx.
  // The page of one booked session (COACH-SESSION-C-M) has its chat sign and its Message button in session/__tests__/coachSession.test.tsx.
  // A client's food page (FAST-FOOD-M) has its chat sign and the meal's Message button in client-food/__tests__/ClientFoodScreen.test.tsx.
  const rows = [...ENTRIES.map(([probe]) => (probe === 'CoachBriefScreen' ? 'briefActions.ts' : `${path.basename(probe)}.tsx`)),
    'CoachInboxV2.tsx', 'ClientDetailScreen.tsx', 'CoachSafetyAlertScreen.tsx', 'ClientInsightScreen.tsx', 'ClientLookupScreen.tsx', 'PlanEnded.tsx', 'NewClients.tsx', 'ClientPlanScreen.tsx', 'CoachSessionScreen.tsx', 'ClientFoodScreen.tsx',
    'pushTapRouter.ts']; // COACH-ROW-CHAT: a coach's message row (the COACH-ROW-CHAT cases below)
  expect(callers.map(([file]) => file).sort()).toEqual(rows.sort());
  // Only the navigator, the chat itself, the rule that hides the bar in it (chatTabBar.ts opens nothing) and Clients screens
  // that open a chat over themselves name the route.
  const naming = SOURCES.filter(([, source]) => /["']ClientMessages["']/.test(source)).map(([file]) => file);
  expect(naming.sort()).toEqual(
    ['ClientDetailScreen.tsx', 'ClientMessagesScreen.tsx', 'CoachNavigator.tsx', 'chatTabBar.ts', 'coachInbox.ts'].sort(),
  );
});

// COACH-ROW-CHAT (owner 203-D4, #203-E22: "open the clients chat"): a coach's "New message from <client>" row in the
// notification list opens that client's chat the way the inbox row does (chatTarget through openTarget), and Back still
// lands on the inbox (the part of COACH-CHAT-BACK that stays). The raw row is the server's, key for key, through the real
// normalizer, the real routeNotification, routePushTap, attachPushNavigator and setPushSession, into the real navigator.
const { normalizeNotification } = jest.requireActual('../../services/notificationsApi');
const { routeNotification } = jest.requireActual('../../screens/notifications/NotificationCenterScreen');
const DANA = { clientId: '0b9a2a52-6f0e-4c39-9d43-2f1f3c1f6a01', clientName: 'Dana' };
const RAY = { clientId: '5d3c1e7a-8b2f-4a6d-9e10-7f4b2c8d9a02', clientName: 'Ray' };
/**
 * growth-project-backend 579104f0: sendAsClient -> notifyNewMessage(coachId, clientId, coachId, clientId)
 * (messaging.service.ts:1039, :557-573: threadId = the client's id, senderName = resolveSenderName :200-210) ->
 * MessageReceivedEmitter.emit (message-received.emitter.ts:35-47) -> createNotification (notifications.service.ts:607-617),
 * read back whole by GET /notifications (notifications.controller.ts:58-65; findMany with no select, :726-730).
 */
const messageRow = (id: string, senderName: string, threadId?: string, deepLink = `tgp://messages/${threadId}`) => ({
  id,
  user_id: 'coach-1', // emitter :41, the client's current coach (messaging.service.ts:993)
  kind: 'message_received', // emitter :42
  payload: threadId === undefined ? { senderName } : { senderName, threadId }, // emitter :44 (JSON drops an undefined threadId)
  body: `New message from ${senderName}`, // emitter :37
  deep_link: deepLink, // emitter :38, :45
  channel: 'inapp', // emitter :46
  read_at: null, // schema.prisma model Notification
  created_at: '2026-11-09T20:00:00.000Z',
  ai_draft_id: null,
  inbox_hidden: false,
});
const rowFor = ({ clientId, clientName }: { clientId: string; clientName: string }, id = `n-${clientId}`) =>
  messageRow(id, clientName, clientId);
const tapRow = (raw: object) => act(async () => {
  pushTap();
  routeNotification(normalizeNotification(raw), { navigate: jest.fn() }); // NotificationCenterScreen.tsx:82-90
});

it('COACH-ROW-CHAT flag on: a message row opens that client\'s chat over the inbox in one navigate; Back lands on the inbox', async () => {
  const view = await mount();
  await act(async () => ref.navigate('ClientsStack', { screen: 'NotificationCenter' }));
  const navigate = jest.spyOn(ref, 'navigate');
  await tapRow(rowFor(DANA));
  expect(navigate.mock.calls).toEqual([['Messages', { screen: 'ClientMessages', params: DANA, initial: false }]]);
  expect([focusedTab(), stackOf('Messages'), ref.getCurrentRoute()?.params]).toEqual(['Messages', ['MessagesInbox', 'ClientMessages'], DANA]);
  expect(onBar(view)).toBe(0);
  navigate.mockRestore();
  await act(async () => ref.goBack());
  expect([focusedTab(), ref.getCurrentRoute()?.name]).toEqual(['Messages', 'MessagesInbox']);
  expect(view.getByRole('tab', { name: MESSAGES_TAB })).toBeSelected();
});

it.each([
  ['a chat', [['ClientMessages', RAY]]],
  ['a chat and its contact page', [['ClientMessages', RAY], ['ContactView', { contactId: RAY.clientId, displayName: RAY.clientName }]]],
] as const)('COACH-ROW-CHAT flag on: with %s for another client left open with unsent text, the row puts this chat right on the inbox; the other keeps its text', async (_left, left) => {
  const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const view = await mount();
  await openChat(RAY);
  await fireEvent.changeText(view.getByLabelText('Message text'), 'Ray, your plan is in');
  for (const [screen, params] of left.slice(1)) await act(async () => ref.navigate('Messages', { screen, params }));
  const before = messagesKeys();
  await act(async () => ref.navigate('ClientsStack', { screen: 'NotificationCenter' }));
  await tapRow(rowFor(DANA));
  expect(ask).not.toHaveBeenCalled();
  expect([stackOf('Messages'), messagesKeys()[0], before.includes(messagesKeys()[1]), ref.getCurrentRoute()?.params, box(view)])
    .toEqual([['MessagesInbox', 'ClientMessages'], before[0], false, DANA, '']);
  await act(async () => ref.goBack());
  expect(ref.getCurrentRoute()?.name).toBe('MessagesInbox'); // the inbox, never the other chat
  await openChat(RAY);
  expect(box(view)).toBe('Ray, your plan is in');
  ask.mockRestore();
});

it('COACH-ROW-CHAT flag off: the row opens the chat where chatTarget\'s off form puts it, over the client list; Back lands there', async () => {
  mockFlags.coachTabsV2 = false;
  await mount();
  await act(async () => ref.navigate('ClientsStack', { screen: 'NotificationCenter' }));
  await tapRow(rowFor(DANA));
  expect([focusedTab(), stackOf('ClientsStack'), stackOf('Messages'), ref.getCurrentRoute()?.params])
    .toEqual(['ClientsStack', ['ClientsList', 'NotificationCenter', 'ClientMessages'], undefined, DANA]);
  await act(async () => ref.goBack());
  expect(ref.getCurrentRoute()?.name).toBe('NotificationCenter'); // chatTarget off: the chat over the screen it opened from
});

it('COACH-ROW-CHAT: of two rows for two clients, the second opens the second client\'s chat', async () => {
  await mount();
  const rows = [rowFor(RAY, 'n-1'), rowFor(DANA, 'n-2')].map((raw) => normalizeNotification(raw)); // the list, in order
  await act(async () => { pushTap(); routeNotification(rows[1], { navigate: jest.fn() }); });
  expect(ref.getCurrentRoute()?.params).toEqual(DANA);
  await act(async () => ref.goBack());
  await act(async () => { pushTap(); routeNotification(rows[0], { navigate: jest.fn() }); });
  expect(ref.getCurrentRoute()?.params).toEqual(RAY);
});

it('COACH-ROW-CHAT: the name the row opens with is the one the inbox row opens the same chat with', async () => {
  // CoachInboxV2.tsx:239 passes counterpart.display_name (messaging-inbox.service.ts:224, the user's trimmed name), the
  // same text the row's senderName holds (messaging.service.ts:206) for a client with a name.
  inboxTap = (n) => require('../coachInbox').openInboxChat(n, DANA.clientId, 'Dana');
  const view = await mount();
  await fireEvent.press(view.getByRole('tab', { name: MESSAGES_TAB }));
  await fireEvent.press(view.getByText('../screens/coach/MessagesScreen'));
  const fromInbox = ref.getCurrentRoute()?.params;
  await act(async () => ref.goBack());
  await tapRow(rowFor(DANA));
  expect(ref.getCurrentRoute()?.params).toEqual(fromInbox);
  expect((ref.getCurrentRoute()?.params as { clientName: string }).clientName).toBe('Dana');
});

it.each([
  ['a bare tgp://messages row (no thread)', messageRow('n-bare', 'Dana', undefined, 'tgp://messages')],
  ['a row whose thread is not a UUID', messageRow('n-bad', 'Dana', 'client-1', 'tgp://messages/client-1')],
  ['a row for a client with no name (the server writes "Your coach")', messageRow('n-anon', 'Your coach', DANA.clientId)],
  ['a row with a blank name', messageRow('n-blank', '  ', DANA.clientId)],
])('COACH-ROW-CHAT flag on: %s opens the inbox, as today, never a chat with a made-up or blank name', async (_name, raw) => {
  await mount();
  await openChat(RAY);
  await act(async () => ref.navigate('CommandCenter'));
  await tapRow(raw);
  expect([focusedTab(), stackOf('Messages')]).toEqual(['Messages', ['MessagesInbox']]);
});

it.each([
  [true, true, 0],
  [true, false, 6],
])('BRIEFA: with coachBrief %s and coachBriefGate %s the open brief leaves %s tabs on the bar, and leaving it restores six', async (brief, gate, shown) => {
  Object.assign(mockFlags, { coachBrief: brief, coachBriefGate: gate });
  const view = await mount();
  await act(async () => ref.navigate('SettingsStack', { screen: 'CoachBrief' }));
  expect(view.queryAllByRole('tab')).toHaveLength(shown);
  await act(async () => ref.navigate('SettingsStack', { screen: 'SettingsHome' }));
  expect(view.getAllByRole('tab')).toHaveLength(6);
  mockFlags.coachBrief = true;
});

// FIN-871R6 (m#879 Opus B2 / Sol B879-2): the coach's space chat is full screen, as the member's (GOAL 05b): the bar
// steps aside while it is open, on the six-tab bar (EntryTabBar reads the open route's style) and on today's bar.
it.each([
  [true, 6],
  [false, 7],
])('with coachTabsV2 %s the open space chat leaves no tabs on the bar, and leaving it restores %s', async (v2, tabs) => {
  mockFlags.coachTabsV2 = v2;
  const view = await mount();
  expect(view.getAllByRole('tab')).toHaveLength(tabs);
  await act(async () => ref.navigate('CommunityStack', { screen: 'CommunitySpaceChat', params: { cohortId: 'c-1' } }));
  expect(view.queryAllByRole('tab')).toHaveLength(0);
  await act(async () => ref.navigate('CommunityStack', { screen: 'CoachCommunityHome' }));
  expect(view.getAllByRole('tab')).toHaveLength(tabs);
});
