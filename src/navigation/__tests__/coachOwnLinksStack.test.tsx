/**
 * FIX-1104-1 (m#1104 AUDIT LS B1, AUDIT LO C2): what a signed-in coach sees after a tap on an invite link or a space
 * link. coachOwnLinks.test.tsx pins that something opens; this file pins which screen, over what, and what stays on the
 * phone.
 * Real: RootNavigator, NavigationContainer with the app's link config, the router, CoachNavigator,
 * CoachCommunityNavigator, the kept invite code (AsyncStorage) and the client's box that reads it. Stand-ins: HTTP, the
 * phone's Linking, every coach screen (its name; two are forms), and the client and sign-in stacks, which hold only the
 * routes these links name.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Platform, Text, TextInput } from 'react-native';
import { usePreventRemove, type NavigationContainerRefWithCurrent, type NavigationState, type ParamListBase } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockPhone = {
  user: null as Record<string, unknown> | null,
  initialUrl: null as string | null,
  listeners: new Set<(event: { url: string }) => void>(),
  openedInBrowser: jest.fn(),
};
const mockServer = { setup: async (): Promise<unknown> => ({ data: { is_complete: true } }), write: jest.fn() };
const mockFlags: Record<string, unknown> = {};
const mockNav: { ref?: NavigationContainerRefWithCurrent<ParamListBase> } = {};

jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: {
    getInitialURL: async () => mockPhone.initialUrl,
    addEventListener: (_: string, fn: (event: { url: string }) => void) => {
      mockPhone.listeners.add(fn);
      return { remove: () => mockPhone.listeners.delete(fn) };
    },
    openURL: async (url: string) => mockPhone.openedInBrowser(url),
  },
}));
jest.mock('expo-web-browser', () => ({
  ...jest.requireActual('expo-web-browser'), openBrowserAsync: async (url: string) => mockPhone.openedInBrowser(url),
}));
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return { ...actual, createNavigationContainerRef: () => (mockNav.ref = actual.createNavigationContainerRef()) };
});
jest.mock('../../config/featureFlags', () => {
  const actual = jest.requireActual('../../config/featureFlags');
  return { ...actual, featureFlags: Object.assign(mockFlags, actual.featureFlags) };
});
jest.mock('../../lib/userCache', () => ({
  readUserCache: async () => mockPhone.user, readUserCacheSync: () => mockPhone.user, clearUserCache: jest.fn(),
  patchUserCache: async (next: object) => { mockPhone.user = { ...mockPhone.user, ...next }; },
}));
jest.mock('../../services/secureStorage', () => ({ secureStorage: { getItem: async () => (mockPhone.user ? 'session' : null) } }));
jest.mock('../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../services/api', () => {
  const write = (...args: unknown[]) => { mockServer.write(...args); return Promise.resolve({ data: {} }); };
  return {
    __esModule: true,
    default: { get: () => mockServer.setup(), post: write, put: write, patch: write, delete: write },
    authApi: {
      me: async () => ({ data: mockPhone.user }), attachInviteCode: write,
      getInvitePreview: async () => ({ data: { valid: false } }), getSignupPolicy: async () => ({ data: {} }),
    },
    usersApi: { saveName: async (name: string) => ({ data: { ...mockPhone.user, name } }) },
    coachApi: { getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }), getClients: async () => ({ data: [] }) },
  };
});
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../theme/ThemeProvider', () => ({
  useTheme: () => ({ semanticColors: jest.requireActual('../../theme/tokens').lightTokens, colors: new Proxy({}, { get: () => '#000000' }) }),
  LightTheme: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() }, followCoachHaptics: jest.fn() }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockPhone.user }));
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
jest.mock('../../services/notificationsApi', () => ({ fetchUnreadCount: async () => 0 }));
jest.mock('../../services/commandCenterApi', () => ({ __USING_MOCK_DATA: false }));
jest.mock('../../components/NotificationBadge', () => () => null);
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (s: unknown) => s }));
jest.mock('../../components/community/CommunityTermsGate', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../components/OfflineBanner', () => () => null);
jest.mock('../../components/ForegroundNotificationBanner', () => () => null);
jest.mock('../../components/PackageSelectionSheet', () => () => null);
jest.mock('../../lib/packagePromptGate', () => ({ packagePromptDueAtStart: async () => false }));
jest.mock('../../services/support/crisp.service', () => ({ initCrisp: jest.fn(), syncCrispIdentity: jest.fn() }));
jest.mock('../../lib/analytics', () => ({ identify: jest.fn(), track: jest.fn() }));
jest.mock('../../hooks/useLeanOnboardingReconcile', () => ({ useLeanOnboardingReconcile: () => {} }));
jest.mock('../../hooks/useFoodLogQueueSync', () => ({ useFoodLogQueueSync: () => {} }));
jest.mock('../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }), isEffectivelyOnline: () => true,
}));
jest.mock('../../offline', () => ({ triggerSync: async () => {} }));
jest.mock('../../services/firstWinApi', () => ({ firstWinApi: { getStatus: async () => ({ data: { completed: true } }) } }));
jest.mock('../../screenshots', () => ({ isScreenshotMode: () => false }));
jest.mock('../../entitlements/EntitlementProvider', () => ({
  EntitlementProvider: ({ children }: { children: React.ReactNode }) => children,
  useEntitlement: () => ({ refreshEntitlement: async () => undefined }),
}));
jest.mock('../../entitlements/dunning/DunningLockoutProvider', () => ({
  DunningLockoutProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../services/PersistedQueryCacheGate', () => ({
  PersistedQueryCacheGate: ({ children }: { children: React.ReactNode }) => children,
}));

/** A stack of name-only screens; Home also draws the client's real invite box. */
function mockStack(names: string[]) {
  const Stack = jest.requireActual('@react-navigation/native-stack').createNativeStackNavigator();
  const Screen = ({ route }: { route: { name: string } }) => {
    const Box = require('../../components/PendingInviteBanner').default;
    return <><Text>{route.name}</Text>{route.name === 'HomeMain' ? <Box /> : null}</>;
  };
  return () => <Stack.Navigator>{names.map((name) => <Stack.Screen key={name} name={name} component={Screen} />)}</Stack.Navigator>;
}
jest.mock('../AuthNavigator', () => mockStack(['Welcome', 'Login', 'CreateAccount', 'PublicSpacePreview']));
jest.mock('../CoachWizardNavigator', () => mockStack(['CoachWizardStep1']));
jest.mock('../ConsultationOnboardingNavigator', () => () => null);
jest.mock('../OnboardingNavigator', () => () => null);
jest.mock('../ClientNavigator', () => {
  const Tab = jest.requireActual('@react-navigation/bottom-tabs').createBottomTabNavigator();
  const tabs = { Home: ['HomeMain', 'Messages'], CommunityTab: ['CommunityHome', 'PublicSpacePreview'], MoreTab: ['MoreIndex'] };
  const screens = Object.entries(tabs).map(([name, names]) => <Tab.Screen key={name} name={name} component={mockStack(names)} />);
  return () => <Tab.Navigator screenOptions={{ headerShown: false }}>{screens}</Tab.Navigator>;
});

const DISCARD_ASK = jest.fn();
/** BulkInvite keeps its text in its own state (no guard); the broadcast composer asks before its text is lost. */
function mockForm(label: string, guarded: boolean) {
  return function Form() {
    const [text, setText] = React.useState('');
    usePreventRemove(guarded && text !== '', DISCARD_ASK);
    return <TextInput accessibilityLabel={label} value={text} onChangeText={setText} />;
  };
}
for (const navigator of ['CoachNavigator', 'CoachCommunityNavigator']) {
  const source = fs.readFileSync(path.join(__dirname, '..', `${navigator}.tsx`), 'utf8');
  for (const [, modulePath] of source.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
    const Leaf = () => <Text>{modulePath}</Text>;
    jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: Leaf }));
  }
}
jest.doMock('../../screens/coach/BulkInviteScreen', () => ({ __esModule: true, default: mockForm('Emails', false) }));
jest.doMock('../../screens/coach/broadcasts/BroadcastComposerScreen', () => ({ __esModule: true, default: mockForm('Broadcast', true) }));
jest.doMock('../../screens/community/CoachNewSpaceScreen', () => ({ __esModule: true, default: mockForm('Space name', true) }));
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
const Programs = () => null;
jest.doMock('../ProgramsStackNavigator', () => ({ __esModule: true, default: Programs }));

const RootNavigator = require('../RootNavigator').default;
const { authEvents } = require('../../utils/authEvents');
const { __resetPushTapRouterForTests, holdPublicSpaceJoin, routeAppLink } = require('../../services/pushTapRouter');

const WEB = 'https://app.trygrowthproject.com';
const TOKEN = 'ABCDEFGHIJKLMNOPQRSTUV';
const INVITE = `${WEB}/join/TGP-ABC2345`;
const SPACE = `${WEB}/s/${TOKEN}`;
const COACH = { id: 'coach-one', name: 'Sam Rivera', role: 'coach', profile: {} };
const OWNER = { ...COACH, id: 'owner-one', role: 'owner' };
const CLIENT = {
  id: 'client-one', name: 'Alex Moss', role: 'student', profile: { onboarding_completed: true, date_of_birth: '1990-01-01' },
};
const CODES = ['ClientsStack', ['ClientsList', 'InviteCodes']];
const COMMUNITY = ['CommunityStack', ['CoachCommunityHome']];
const SWITCHES = {
  communityTab: true, coachCommunity: true, coachTabsV2: true, communitySpaceChat: true, communityHomeV2: true, mwbPrograms: true,
};

beforeEach(async () => {
  jest.clearAllMocks();
  Object.assign(mockFlags, SWITCHES);
  Object.assign(mockPhone, { user: COACH, initialUrl: null });
  mockPhone.listeners.clear();
  mockServer.setup = async () => ({ data: { is_complete: true } });
  await AsyncStorage.clear();
  __resetPushTapRouterForTests();
});
afterEach(cleanup);

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 50)); });
const nav = () => mockNav.ref as NavigationContainerRefWithCurrent<ParamListBase>;
const start = async (initialUrl: string | null = null) => {
  mockPhone.initialUrl = initialUrl;
  await render(<RootNavigator />);
  await settle();
};
const tap = async (url: string) => {
  await act(async () => { [...mockPhone.listeners].forEach((fn) => fn({ url })); });
  await settle();
};
const signIn = async (user: Record<string, unknown> | null) => {
  mockPhone.user = user;
  await act(async () => { authEvents.emit(); });
  await settle();
};
const stackOf = (tab: string) =>
  (nav().getRootState().routes.find((r) => r.name === tab)?.state as NavigationState | undefined)?.routes.map((r) => r.name);
/** The tab in front and what is open in it. */
const front = () => {
  const { routes, index } = nav().getRootState();
  return [routes[index].name, stackOf(routes[index].name)];
};
const go = (name: string, params?: object) => act(async () => { nav().navigate(name, params); });
const keptCode = () => AsyncStorage.getItem('pending_invite_code');

describe.each([['a coach, Android', COACH, 'android'], ['the owner account, iPhone', OWNER, 'ios']])('signed in as %s', (_who, user, os) => {
  const realOs = Platform.OS;
  const setOs = (value: string) => Object.defineProperty(Platform, 'OS', { configurable: true, value });
  beforeEach(() => { mockPhone.user = user; setOs(os); });
  afterEach(() => setOs(realOs));

  it.each([
    ['their invite link', INVITE, CODES],
    ['their invite link, app form', 'tgp://join/TGP-ABC2345', CODES],
    ['another coach\'s invite link', `${WEB}/join/GP-OTHER1?from=mail`, CODES],
    ['their space link', SPACE, COMMUNITY],
    ['their space link, app form', `tgp://s/${TOKEN}`, COMMUNITY],
  ])('%s opens its screen, warm and cold, and nothing is kept, joined or sent to the browser', async (_link, url, screenOpened) => {
    await start();
    await go('MoneyStack');
    await tap(url);
    expect(front()).toEqual(screenOpened);
    await cleanup();
    __resetPushTapRouterForTests();
    await start(url);
    expect(front()).toEqual(screenOpened);
    expect(await keptCode()).toBeNull();
    expect(mockServer.write).not.toHaveBeenCalled();
    expect(mockPhone.openedInBrowser).not.toHaveBeenCalled();
  });
});

it('a coach without the Community tab: their space link opens Home', async () => {
  mockFlags.coachCommunity = false;
  await start();
  await go('MoneyStack');
  await tap(SPACE);
  expect(front()[0]).toBe('CommandCenter');
});

it('the same link twice: one copy of the codes page, and the link works again after Back', async () => {
  await start();
  await go('Messages');
  await tap(INVITE);
  await tap(INVITE);
  expect(front()).toEqual(CODES);
  await act(async () => { nav().goBack(); });
  expect(front()).toEqual(['ClientsStack', ['ClientsList']]);
  await tap(INVITE);
  expect(front()).toEqual(CODES);
});

it.each([
  ['the invite by email page, under the codes page', 'ClientsStack', 'BulkInvite', 'Emails', INVITE, ['ClientsList', 'BulkInvite', 'InviteCodes']],
  ['a broadcast, in its own tab', 'Messages', 'CoachBroadcastComposer', 'Broadcast', INVITE, ['MessagesInbox', 'CoachBroadcastComposer']],
  ['a new space, still in front', 'CommunityStack', 'CoachCommunityNewSpace', 'Space name', SPACE, ['CoachCommunityHome', 'CoachCommunityNewSpace']],
])('a coach in the middle of a form keeps it: %s', async (_name, tab, form, label, url, stack) => {
  await start();
  await go(tab, { screen: form, initial: false });
  await act(async () => { fireEvent.changeText(screen.getByLabelText(label), 'half written'); });
  await tap(url);
  expect(front()[0]).toBe(url === INVITE ? 'ClientsStack' : 'CommunityStack');
  expect(stackOf(tab)).toEqual(stack);
  expect(DISCARD_ASK).not.toHaveBeenCalled();
  if (tab === 'ClientsStack') await act(async () => { nav().goBack(); });
  else await go(tab);
  expect(screen.getByLabelText(label).props.value).toBe('half written');
});

it.each([['their invite link', INVITE, CODES], ['their space link', SPACE, COMMUNITY]])(
  'a cold start on %s waits for a slow start, and for setup to be finished', async (_name, url, screenOpened) => {
    let answer: (setup: unknown) => void = () => {};
    mockServer.setup = () => new Promise((resolve) => { answer = resolve; });
    await start(url);
    expect(nav().isReady()).toBe(false);
    await act(async () => { answer({ data: { is_complete: false } }); });
    await settle();
    expect(nav().getCurrentRoute()?.name).toBe('CoachWizardStep1');
    mockServer.setup = async () => ({ data: { is_complete: true } });
    await signIn(COACH);
    expect(front()).toEqual(screenOpened);
  });

it.each([['the preview read', false], ['Join tapped there', true]])(
  'a space link opened signed out, %s, then a coach signs in: Community opens and nothing is joined', async (_name, join) => {
    mockPhone.user = null;
    await start(SPACE);
    expect(nav().getCurrentRoute()?.name).toBe('PublicSpacePreview');
    if (join) holdPublicSpaceJoin(TOKEN);
    await signIn(COACH);
    expect(front()).toEqual(COMMUNITY);
    expect(mockServer.write).not.toHaveBeenCalled();
  });

it('no code from a coach\'s tap waits for the client who signs in next, however the coach\'s session ended', async () => {
  await start();
  await tap(INVITE);
  await signIn(null);
  await signIn(CLIENT);
  expect(front()).toEqual(['Home', ['HomeMain']]);
  expect(await keptCode()).toBeNull();
  expect(screen.queryByTestId('pending-invite-banner')).toBeNull();
});

// NAME-ASK-2-M: the name question is a small stack of its own now, so a navigator is there while a link waits.
it.each<[string, Record<string, unknown>, string, unknown]>([
  ['a coach, their invite link', COACH, INVITE, CODES],
  ['a coach, their space link', COACH, SPACE, COMMUNITY],
  ['a client, a space link', CLIENT, SPACE, ['CommunityTab', ['CommunityHome', 'PublicSpacePreview']]],
  ['a client, an invite link', CLIENT, INVITE, ['Home', ['HomeMain']]],
])('%s, with no name yet: the question first, warm and cold, then the link', async (_who, user, url, opened) => {
  for (const when of ['warm', 'cold']) {
    mockPhone.user = { ...user, name: '' };
    await start(when === 'cold' ? url : null);
    if (when === 'warm') await tap(url);
    expect(nav().getCurrentRoute()?.name).toBe('NameAsk');
    expect(screen.getByText('What is your name?')).toBeTruthy();
    await act(async () => { fireEvent.changeText(screen.getByLabelText('Full name'), 'Jo Smith'); });
    await act(async () => { fireEvent.press(screen.getByRole('button', { name: 'Continue' })); });
    await settle();
    expect(front()).toEqual(opened);
    expect(await keptCode()).toBe(user === CLIENT && url === INVITE ? 'TGP-ABC2345' : null);
    await cleanup();
    __resetPushTapRouterForTests();
  }
});

describe('unchanged', () => {
  it('a client keeps the page they are on and gets the invite box on Home', async () => {
    mockPhone.user = CLIENT;
    await start();
    await go('MoreTab');
    await tap(INVITE);
    expect(front()[0]).toBe('MoreTab');
    expect(await keptCode()).toBe('TGP-ABC2345');
    await go('Home');
    await waitFor(() => expect(screen.getByText('Attach "TGP-ABC2345" to your account.')).toBeTruthy());
  });

  it('a client\'s space link opens the preview', async () => {
    mockPhone.user = CLIENT;
    await start();
    await tap(SPACE);
    expect(nav().getCurrentRoute()).toMatchObject({ name: 'PublicSpacePreview', params: { token: TOKEN } });
  });

  it('a client\'s invite link never takes the place of a link that is still waiting', async () => {
    mockPhone.user = null;
    await start();
    await act(async () => { routeAppLink('messages'); });
    mockPhone.user = CLIENT;
    await tap(INVITE); // signed in, the app not drawn yet
    await signIn(CLIENT);
    expect(front()).toEqual(['Home', ['HomeMain', 'Messages']]);
  });

  it.each(['warm', 'cold'])('signed out, %s: an invite link opens sign-up with the code, a space link its preview', async (when) => {
    mockPhone.user = null;
    await start(when === 'cold' ? INVITE : null);
    if (when === 'warm') await tap(INVITE);
    expect(nav().getCurrentRoute()).toMatchObject({ name: 'CreateAccount', params: { invite_code: 'TGP-ABC2345' } });
    expect(await keptCode()).toBeNull();
    await tap(SPACE);
    expect(nav().getCurrentRoute()).toMatchObject({ name: 'PublicSpacePreview', params: { token: TOKEN } });
  });
});
