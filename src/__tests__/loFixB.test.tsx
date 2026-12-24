/**
 * LO lens, growth-project-mobile#1210, round 1. A person without a coach with a coach's code, on an iPhone, on Android and
 * in a browser; the set-up is the author's (joinACoach.test.tsx), the cases are this seat's.
 */
import React, { useState } from 'react';
import { Modal, Pressable, Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { as, freshPhone, later, phone, say } from '../testSupport/phoneWindows';

jest.mock('../lib/joinPackage', () => jest.requireActual('../lib/joinPackage.lofix'));
jest.mock('../components/coachless/CoachCodeSheet', () => jest.requireActual('../components/coachless/CoachCodeSheet.lofix'));
jest.mock('../components/coachless/CoachlessHomeSlot', () => jest.requireActual('../components/coachless/CoachlessHomeSlot.lofix'));
jest.mock('../screens/client/YouScreen', () => jest.requireActual('../screens/client/YouScreen.lofix'));
jest.mock('../screens/client/MessagesScreen', () => jest.requireActual('../screens/client/MessagesScreen.lofix'));
jest.mock('../components/join/JoinPackageHost', () => jest.requireActual('../components/join/JoinPackageHost.lofix'));
jest.mock('../entitlements/EntitlementProvider', () => jest.requireActual('../entitlements/EntitlementProvider.lofix'));
jest.mock('../entitlements/PaywallSheet', () => jest.requireActual('../entitlements/PaywallSheet.lofix'));
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../testSupport/phoneWindows').HOST);
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../storage/mmkv', () => {
  const none = { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined };
  return { cacheStorage: none, prefsStorage: none };
});
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: [] })), post: jest.fn(async () => ({ data: {} })), delete: jest.fn() },
  messagesApi: { list: async () => mockList(), coachReview: async () => ({ data: { coachReviewedAt: null } }), send: jest.fn(), markRead: async () => ({ data: {} }) },
  profileApi: { get: async () => ({ data: {} }) },
  authApi: { attachInviteCode: jest.fn() },
}));
jest.mock('../services/realtime', () => ({ subscribeToMessages: () => () => undefined, onRealtimeAuthRefresh: () => undefined }));
jest.mock('../services/queryClient', () => ({ queryClient: new (jest.requireActual('@tanstack/react-query').QueryClient)() }));
jest.mock('../services/authActions', () => ({ prepareSignOutConfirm: jest.fn(), signOut: jest.fn() }));
jest.mock('../hooks/useFeatureFlags', () => { const flags = { messaging_core_v2: false, coachless_home: true }; return { useFeatureFlags: () => ({ flags }) }; });
let mockMe: Record<string, unknown>;
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockMe }));
jest.mock('../lib/userCache', () => ({ ...jest.requireActual('../lib/userCache'), readUserCacheSync: () => mockMe, readUserCache: async () => mockMe, patchUserCache: async (more: object) => { mockMe = { ...mockMe, ...more }; } }));
jest.mock('../hooks/useBlockedUsersHydration', () => ({ useBlockedUsersHydration: () => ({ serverHydrationComplete: true }) }));
jest.mock('../hooks/useWorkoutBuilder', () => ({ useMyWorkoutAssignments: () => ({ data: [] }) }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../lib/coachSharingNotice', () => ({ useCoachSharingNotice: () => null }));
jest.mock('expo-clipboard', () => ({ setStringAsync: async () => undefined }));
jest.mock('../config/featureFlags', () => { const real = jest.requireActual('../config/featureFlags'); return { ...real, featureFlags: { ...real.featureFlags, iosHideNonP2PPurchases: true } }; });
const mockEntitled = { active: false };
jest.mock('../api/clientPaymentsApi', () => ({ clientPaymentsApi: { getEntitlement: async () => ({ ok: true, data: mockEntitled }), getPackages: async () => ({ ok: true, data: [] }) } }));
const COACH = { id: 'c1', name: 'Dana', photo_url: null, business_name: null, bio: null };
const PACKAGE = { id: 'p1', name: 'Strength', amount_cents: 9900, currency: 'usd', billing_type: 'one_time', interval: null, interval_count: 1, recurring_amount_cents: null, recurring_interval: null, recurring_interval_count: null, trial_days: 0, is_free: false };
const PAID = {
  status: 'checkout_required', already_attached: false, coach: COACH, next: { featured_package: null, packages_available: 1 }, grant: null, replayed: false,
  join: { status: 'checkout_required', grant_mode: 'none', coach: { id: 'c1', first_name: 'Dana' }, code: 'TGP-ABC2345', package: PACKAGE },
};
const FREE = { ...PAID, status: 'attached', join: { ...PAID.join, status: 'granted', grant_mode: 'free' } };
const mockRedeem = jest.fn();
const mockNoCoach = async () => { throw { response: { status: 409, data: { code: 'NO_COACH_ASSIGNED' } } }; };
let mockList: () => Promise<unknown> = mockNoCoach;
let mockHomeAnswer: () => unknown = () => ({ enabled: true, home: mockHome });
const mockHome = { eligible: true, coach_attached: false, banner: { title: 'Title', offer_text: 'Offer', code: 'GP-TOP' }, roman_card: null, roman_card_hidden_reason: null, featured_coach: null };
jest.mock('../api/coachlessApi', () => ({
  ...jest.requireActual('../api/coachlessApi'), checkCoachCode: async () => ({ valid: true, coach: { id: 'c1', name: 'Dana', photo_url: null, business_name: null, bio: null } }),
  redeemCoachCode: () => mockRedeem(), getCoachlessHome: async () => mockHomeAnswer(),
}));
jest.mock('../screens/join/JoinPackageScreen', () => { const { Text: T } = jest.requireActual('react-native'); return { __esModule: true, default: () => <T testID="package-page">Package</T> }; });
let mockParams: { openCoachCode?: boolean } | undefined;
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ key: 'messages', name: 'Messages', params: mockParams }),
  useNavigation: () => mockNavigation,
  useFocusEffect: (cb: () => void | (() => void)) => { jest.requireActual('react').useEffect(() => cb(), [cb]); },
}));
const mockNavigation = { goBack: jest.fn(), navigate: jest.fn(), setParams: () => { mockParams = undefined; }, addListener: () => () => undefined, isFocused: () => true, getParent: () => ({ navigate: jest.fn() }) };

import { queryClient } from '../services/queryClient';
import { EntitlementProvider, useEntitlement } from '../entitlements/EntitlementProvider';
import { PaywallSheet } from '../entitlements/PaywallSheet';
import { ProtectedScreen } from '../entitlements/ProtectedScreen';
import { entitlementEvents } from '../entitlements/entitlementEvents';
import CoachlessHomeSlot from '../components/coachless/CoachlessHomeSlot';
import FinishJoining from '../components/join/FinishJoining';
import JoinPackageHost from '../components/join/JoinPackageHost';
import { takePresentedJoin } from '../lib/joinPackage';
import MessagesScreen from '../screens/client/MessagesScreen';
import YouScreen from '../screens/client/YouScreen';
import AddCoachCodeScreen from '../screens/client/settings/AddCoachCodeScreen';

/** Whether the window that holds this part is the one the phone shows. */
type Part = { parent: Part | null; type: unknown; props: Record<string, unknown> };
const drawn = (view: RenderResult, id: string) => view.queryAllByTestId(id, { includeHiddenElements: true }) as unknown as Part[];
const shows = (view: RenderResult, id: string) => drawn(view, id).some((part) => {
  let at: Part | null = part;
  while (at && at.type !== 'RCTModalHostView') at = at.parent;
  return !!at && !!phone.up && (phone.up.props as unknown as { identifier: number }).identifier === at.props.identifier;
});
/** No window at all. Never the window itself in an expect: it holds the whole tree. */
const free = () => phone.up === null;
/** One finger on a button of the page: no window stands over it, and the unseen part takes it where that lies there. */
const finger = async (view: RenderResult, id: string, nth = 0) => {
  expect(free()).toBe(true);
  const over = view.queryByTestId('window-ask-again');
  if (over) await fireEvent(over, 'touchEnd'); else await fireEvent.press(view.getAllByTestId(id)[nth]);
  await later(0);
};
const press = (view: RenderResult, id: string) => say(() => { void fireEvent.press(view.getByTestId(id, { includeHiddenElements: true })); });
/** The clock in steps of 20 ms, each drawn. */
const pass = async (ms: number) => { for (let gone = 0; gone < ms; gone += 20) await later(20); };
const refuse = () => say(() => entitlementEvents.emitRequired({ status: 402, code: 'CLIENT_ENTITLEMENT_REQUIRED', message: 'Choose a plan to continue.' }));
const CODE = 'coach-code-sheet';
const PLAN = 'paywall-sheet';
const JOIN = 'paywall-message-coach';
const PAGE = 'package-page';
/** Some other window, refused or not, that nobody here opened. */
const another = () => { phone.up = { props: { visible: true, testID: 'another' } }; };

const went = jest.fn();
/** The app around a page: "Join a coach" leads to the chat (RootNavigator), and the page of a package stands beside the tabs. */
const App = ({ page, stays = false }: { page: React.ReactElement; stays?: boolean }) => {
  const [visits, setVisits] = useState(0);
  return (
    <QueryClientProvider client={queryClient}>
      <EntitlementProvider onMessageCoach={(code) => { went(code); if (stays) return; mockParams = code === true ? { openCoachCode: true } : undefined; setVisits((n) => n + 1); }}>
        {visits ? <MessagesScreen /> : page}
        <Door />
        <JoinPackageHost />
      </EntitlementProvider>
    </QueryClientProvider>
  );
};
/** "Join a coach" of any other page. */
const Door = () => { const { messageCoach } = useEntitlement(); return <Pressable testID="door" onPress={messageCoach}><Text>Door</Text></Pressable>; };
const open = async (page: React.ReactElement, stays = false) => { const view = await render(<App page={page} stays={stays} />); await pass(100); return view; };

beforeEach(async () => {
  freshPhone(); mockParams = undefined; mockEntitled.active = false; went.mockClear();
  mockMe = { id: 'client-1', email: 'a@example.com', role: 'student', coach_id: null };
  mockRedeem.mockReset().mockResolvedValue(PAID);
  mockList = mockNoCoach; mockHomeAnswer = () => ({ enabled: true, home: mockHome });
  queryClient.clear(); takePresentedJoin(); await AsyncStorage.clear();
});


type Host = [string, () => React.ReactElement, string];
const HOSTS: Host[] = [
  ['the chat', () => <MessagesScreen />, 'messages-no-coach-code'],
  ['Home', () => <CoachlessHomeSlot part="join" />, 'coachless-join'],
  ['You', () => <YouScreen />, 'you-enter-code'],
];
const join = async (view: RenderResult, button: string) => {
  await finger(view, button); await pass(600);
  await fireEvent.changeText(view.getByTestId('coach-code-input'), 'TGP-ABC2345'); await pass(60);
  await press(view, 'coach-code-join');
};
/** A tap on the page itself while the window over it still leaves, if the phone takes one then. */
const early = press;

describe('A. what changes under the sheet while it leaves', () => {
  it.each([['ios', 300], ['ios', 700], ['android', 0]] as [string, number][])('%s %i ms: a free code in the chat: the thread comes under the leaving sheet, and the page of the package follows', async (os, ms) => {
    as(os); phone.slide = ms; mockRedeem.mockResolvedValue(FREE);
    const view = await open(<MessagesScreen />);
    await finger(view, 'messages-no-coach-code'); await pass(600);
    await fireEvent.changeText(view.getByTestId('coach-code-input'), 'TGP-ABC2345'); await pass(60);
    mockList = async () => ({ data: { messages: [] }, headers: {} });
    await press(view, 'coach-code-join'); await pass(ms + 200);
    expect([shows(view, PAGE), drawn(view, CODE).length, drawn(view, 'messages-no-coach-card').length]).toEqual([true, 0, 0]);
  });
  it.each(['ios', 'android'])('%s: a free code on Home, which then has no offer any more: the page of the package follows', async (os) => {
    as(os); mockRedeem.mockResolvedValue(FREE);
    const view = await open(<CoachlessHomeSlot part="join" />);
    mockHomeAnswer = () => ({ enabled: true, home: { ...mockHome, eligible: false } });
    await join(view, 'coachless-join'); await pass(700);
    expect([shows(view, PAGE), drawn(view, 'coachless-join').length]).toEqual([true, 0]);
  });
});

describe('B. after Join, the button of the page once more while the sheet still leaves', () => {
  it.each(HOSTS)('an iPhone, %s: the page of the package still comes', async (_h, page, button) => {
    const view = await open(page());
    await join(view, button); await pass(100); await early(view, button); await pass(1500);
    expect([shows(view, PAGE), shows(view, CODE)]).toEqual([true, false]);
  });
});

describe('C. Cancel, then Join on the sheet that still leaves', () => {
  it.each(HOSTS)('an iPhone, %s: no code is sent for a person who has cancelled', async (_h, page, button) => {
    const view = await open(page());
    await finger(view, button); await pass(600);
    await fireEvent.changeText(view.getByTestId('coach-code-input'), 'TGP-ABC2345'); await pass(60);
    await press(view, 'coach-code-cancel'); await pass(60);
    if (view.queryByTestId('coach-code-join', { includeHiddenElements: true })) await press(view, 'coach-code-join');
    await pass(1000);
    expect(mockRedeem.mock.calls.length).toBe(0);
  });
});

describe('D. the page that says a plan is needed', () => {
  it.each(['ios', 'android', 'web'])('%s: two fast taps on its "Join a coach": one sheet for the code, and Cancel is Cancel', async (os) => {
    as(os);
    const view = await open(<Text>Page</Text>);
    await refuse(); await pass(1500);
    const button = view.getByTestId(JOIN, { includeHiddenElements: true });
    await say(() => { void fireEvent.press(button); void fireEvent.press(button); }); await pass(1000);
    expect([shows(view, CODE), drawn(view, CODE).length]).toEqual([true, 1]);
    await press(view, 'coach-code-cancel'); await pass(800);
    expect(free()).toBe(true);
  });
  it('an iPhone: another refusal of the server while that page leaves: "Join a coach" is not lost', async () => {
    const view = await open(<Text>Page</Text>);
    await refuse(); await pass(1500);
    await press(view, JOIN); await pass(100); await refuse(); await pass(1500);
    expect(went.mock.calls).toEqual([[true]]);
  });
  it('an iPhone: the word said twice leads on once', async () => {
    const view = await open(<Text>Page</Text>, true);
    await refuse(); await pass(1500); phone.slide = null; await press(view, JOIN); const word = phone.word!;
    await say(word); await say(word); await pass(100);
    expect(went.mock.calls).toEqual([[true]]);
  });
  it('an iPhone: the person signs out while that page leaves: the word leads nowhere', async () => {
    const view = await open(<Text>Page</Text>, true);
    await refuse(); await pass(1500); phone.slide = null; await press(view, JOIN); const word = phone.word!;
    await view.unmount(); await say(word); await pass(100);
    expect(went).not.toHaveBeenCalled();
  });
  it('an iPhone: the whole way, from the plan-needed page to the page of the package, one tap each', async () => {
    const view = await open(<ProtectedScreen><Text>Page</Text></ProtectedScreen>);
    await refuse(); await pass(1500); await press(view, JOIN); await pass(1000);
    await fireEvent.changeText(view.getByTestId('coach-code-input'), 'TGP-ABC2345'); await pass(60);
    await press(view, 'coach-code-join'); await pass(700);
    expect([shows(view, PAGE), drawn(view, CODE).length, mockRedeem.mock.calls.length]).toEqual([true, 0, 1]);
  });
});

describe('E. two people on one phone, and the sheet after the sheet', () => {
  it('an iPhone: the first person joins and is signed out before the word: the second one sees no page', async () => {
    const view = await open(<MessagesScreen />); phone.slide = 300;
    await finger(view, 'messages-no-coach-code'); await pass(600); phone.slide = null;
    await fireEvent.changeText(view.getByTestId('coach-code-input'), 'TGP-ABC2345'); await pass(60);
    await press(view, 'coach-code-join'); await pass(100); const word = phone.word!;
    await view.unmount(); phone.up = null; await say(word); phone.slide = 300;
    mockMe = { id: 'client-2', email: 'b@example.com', role: 'student', coach_id: null };
    const second = await open(<MessagesScreen />); await pass(1500);
    expect([drawn(second, PAGE).length, free()]).toEqual([0, true]);
  });
  it('an iPhone: a refused code, Cancel, and the next sheet says nothing of it; the wrong code never joins', async () => {
    const view = await open(<MessagesScreen />);
    mockRedeem.mockRejectedValueOnce({ response: { status: 404, data: { code: 'CODE_NOT_FOUND' } } });
    await join(view, 'messages-no-coach-code'); await pass(100);
    expect(drawn(view, 'coach-code-refusal').length).toBe(1);
    await press(view, 'coach-code-cancel'); await pass(500);
    await finger(view, 'messages-no-coach-code'); await pass(600);
    expect([shows(view, CODE), drawn(view, 'coach-code-refusal').length, view.getByTestId('coach-code-input').props.value]).toEqual([true, 0, '']);
  });
  it.each(['ios', 'android'])('%s: a plain code: the welcome, Done, and the page is free', async (os) => {
    as(os); mockRedeem.mockResolvedValue({ ...FREE, join: undefined });
    const view = await open(<MessagesScreen />);
    await join(view, 'messages-no-coach-code'); await pass(100);
    expect([shows(view, CODE), drawn(view, 'coach-code-input').length]).toEqual([true, 0]);
    await say(() => { (phone.up as unknown as { props: { onRequestClose: () => void } }).props.onRequestClose(); }); await pass(800);
    expect([free(), drawn(view, PAGE).length]).toEqual([true, 0]);
  });
  it.each(['ios', 'android'])('%s: the way back (Back key, swipe) does nothing while the join runs or leaves, and closes the sheet before', async (os) => {
    as(os);
    const view = await open(<MessagesScreen />);
    const back = () => say(() => { (phone.up as unknown as { props: { onRequestClose: () => void } }).props.onRequestClose(); });
    await finger(view, 'messages-no-coach-code'); await pass(600); await back(); await pass(500); expect(free()).toBe(true);
    let answer: (v: unknown) => void = () => undefined;
    mockRedeem.mockImplementation(() => new Promise((ok) => { answer = ok; }));
    await join(view, 'messages-no-coach-code'); await pass(100); await back(); await pass(500); expect(shows(view, CODE)).toBe(true);
    await say(() => answer(PAID)); if (os === 'ios') { await back(); } await pass(700);
    expect([shows(view, PAGE), mockRedeem.mock.calls.length]).toEqual([true, 1]);
  });
});

describe('F. other ways to the page of the package', () => {
  it.each(['ios', 'android', 'web'])('%s: You, Settings, add a coach code: the page comes and the settings page goes back once', async (os) => {
    as(os); const goBack = jest.fn();
    const view = await open(<AddCoachCodeScreen navigation={{ goBack }} />);
    await fireEvent.changeText(view.getByTestId('add-coach-code-input'), 'TGP-ABC2345'); await press(view, 'add-coach-code-join'); await pass(100);
    expect([shows(view, PAGE), goBack.mock.calls.length]).toEqual([true, 1]);
  });
  it.each([100, 250])('an iPhone: the page is closed and "Finish joining" tapped %i ms later, while it still leaves: it comes by itself', async (ms) => {
    const view = await open(<><MessagesScreen /><FinishJoining /></>);
    await join(view, 'messages-no-coach-code'); await pass(700); expect(shows(view, PAGE)).toBe(true);
    await say(() => { (phone.up as unknown as { props: { onRequestClose: () => void } }).props.onRequestClose(); });
    await pass(ms); await early(view, 'finish-joining-row'); await pass(1200);
    expect(shows(view, PAGE)).toBe(true);
  });
  it('an iPhone: the same, one touch later it stands in any case', async () => {
    const view = await open(<><MessagesScreen /><FinishJoining /></>);
    await join(view, 'messages-no-coach-code'); await pass(700);
    await say(() => { (phone.up as unknown as { props: { onRequestClose: () => void } }).props.onRequestClose(); });
    await pass(100); await early(view, 'finish-joining-row'); await pass(1500);
    if (free()) { await finger(view, 'finish-joining-row'); await pass(500); }
    expect(shows(view, PAGE)).toBe(true);
  });
});
