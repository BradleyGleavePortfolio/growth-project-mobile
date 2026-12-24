/** LS seat, round 1 of growth-project-mobile#1210: the sheet for the code and the page of its package, attacked. */
jest.mock('../components/coachless/CoachCodeSheet', () => jest.requireActual('../components/coachless/CoachCodeSheet.lsmain'));
jest.mock('../components/coachless/CoachlessHomeSlot', () => jest.requireActual('../components/coachless/CoachlessHomeSlot.lsmain'));
jest.mock('../components/join/JoinPackageHost', () => jest.requireActual('../components/join/JoinPackageHost.lsmain'));
jest.mock('../entitlements/EntitlementProvider', () => jest.requireActual('../entitlements/EntitlementProvider.lsmain'));
jest.mock('../entitlements/PaywallSheet', () => jest.requireActual('../entitlements/PaywallSheet.lsmain'));
jest.mock('../lib/joinPackage', () => jest.requireActual('../lib/joinPackage.lsmain'));
jest.mock('../screens/client/MessagesScreen', () => jest.requireActual('../screens/client/MessagesScreen.lsmain'));
jest.mock('../screens/client/YouScreen', () => jest.requireActual('../screens/client/YouScreen.lsmain'));
import React, { useState } from 'react';
import { Modal, Pressable, Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { as, freshPhone, later, phone, say } from '../testSupport/phoneWindows';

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
  messagesApi: { list: async () => { if (mockMe.coach_id) return { data: [], headers: {} }; throw { response: { status: 409, data: { code: 'NO_COACH_ASSIGNED' } } }; }, coachReview: async () => ({ data: { coachReviewedAt: null } }), send: jest.fn(), markRead: async () => ({ data: {} }) },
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
const mockHome = { eligible: true, coach_attached: false, banner: { title: 'Title', offer_text: 'Offer', code: 'GP-TOP' }, roman_card: null, roman_card_hidden_reason: null, featured_coach: null };
jest.mock('../api/coachlessApi', () => ({
  ...jest.requireActual('../api/coachlessApi'), checkCoachCode: async () => ({ valid: true, coach: { id: 'c1', name: 'Dana', photo_url: null, business_name: null, bio: null } }),
  redeemCoachCode: () => mockRedeem(), getCoachlessHome: async () => ({ enabled: true, home: mockHome }),
}));
jest.mock('../screens/join/JoinPackageScreen', () => {
  const { Text: T } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ join, onClose }: { join: { code: string; package: { name: string } }; onClose: () => void }) => <><T testID="package-page">{`${join.code} ${join.package.name}`}</T><T testID="package-close" onPress={onClose}>Close</T></> };
});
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
import { presentJoinFrom, takePresentedJoin } from '../lib/joinPackage';
import MessagesScreen from '../screens/client/MessagesScreen';
import YouScreen from '../screens/client/YouScreen';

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
  queryClient.clear(); takePresentedJoin(); await AsyncStorage.clear();
});

const PHONES: [string, number][] = [['ios', 300], ['ios', 500], ['ios', 900], ['android', 0], ['web', 0]];
const HOSTS: [string, () => React.ReactElement, string][] = [
  ['the chat', () => <MessagesScreen />, 'messages-no-coach-code'],
  ['Home', () => <CoachlessHomeSlot part="join" />, 'coachless-join'],
  ['You', () => <YouScreen />, 'you-enter-code'],
];

/** What the page of the package says, when the phone shows it. */
const packageSays = (view: RenderResult) => (shows(view, PAGE) ? (drawn(view, PAGE)[0].props.children as string) : null);
const type = async (view: RenderResult, code = 'TGP-ABC2345') => { await fireEvent.changeText(view.getByTestId('coach-code-input'), code); await pass(60); };
const sheetFrom = async (view: RenderResult, button: string) => { await finger(view, button); await pass(600); expect(shows(view, CODE)).toBe(true); };
const CHAT = 'messages-no-coach-code';

describe('LS 1. Cancel is Cancel', () => {
  it.each(HOSTS)('%s, an iPhone: a Join that still meets the sheet as it leaves after Cancel sends nothing', async (_h, page, button) => {
    const view = await open(page());
    await sheetFrom(view, button); await type(view);
    await press(view, 'coach-code-cancel'); await pass(100);
    if (drawn(view, 'coach-code-join').length) await press(view, 'coach-code-join');
    await pass(1500);
    expect([mockRedeem.mock.calls.length, free()]).toEqual([0, true]);
  });
  it('the chat, an iPhone: the same with the go key of the keyboard', async () => {
    const view = await open(<MessagesScreen />);
    await sheetFrom(view, CHAT); await type(view);
    await press(view, 'coach-code-cancel'); await pass(40);
    if (drawn(view, 'coach-code-input').length) await say(() => { void fireEvent(view.getByTestId('coach-code-input', { includeHiddenElements: true }), 'submitEditing'); });
    await pass(1500);
    expect(mockRedeem.mock.calls.length).toBe(0);
  });
});

describe('LS 2. the page of the package: right one, once, by itself', () => {
  it.each([['ios', 300], ['ios', 900], ['android', 0], ['web', 0]] as [string, number][])('%s %i ms: a free package, from the chat, whose thread comes while the sheet leaves', async (os, ms) => {
    as(os); phone.slide = ms; mockRedeem.mockResolvedValue(FREE);
    const view = await open(<MessagesScreen />);
    await sheetFrom(view, CHAT); await type(view); await press(view, 'coach-code-join'); await pass(ms + 100);
    expect([packageSays(view), drawn(view, CODE).length, mockMe.coach_id]).toEqual(['TGP-ABC2345 Strength', 0, 'c1']);
    await press(view, 'package-close'); await pass(1200);
    expect([free(), drawn(view, PAGE).length]).toEqual([true, 0]);
  });
  it.each(HOSTS)('%s, an iPhone that says the word twice: the page once, and closed it stays closed', async (_h, page, button) => {
    const view = await open(page());
    await sheetFrom(view, button); await type(view); phone.slide = null; await press(view, 'coach-code-join'); await pass(100);
    const word = phone.word!; await say(word); await pass(40);
    expect(packageSays(view)).toBe('TGP-ABC2345 Strength');
    const up = phone.up; await say(word); phone.up = up; await pass(40);
    expect(packageSays(view)).toBe('TGP-ABC2345 Strength');
    phone.slide = 300; await press(view, 'package-close'); await pass(400); await say(word); await pass(400);
    expect([free(), drawn(view, PAGE).length]).toEqual([true, 0]);
  });
  it.each(HOSTS)('%s, an iPhone: one code, Not now, another code: the page of the second, and the late word of the first brings nothing', async (_h, page, button) => {
    const view = await open(page());
    phone.slide = null;
    await sheetFrom(view, button); await type(view); await press(view, 'coach-code-join'); await pass(100);
    const first = phone.word!; phone.up = null; await pass(1100); phone.slide = 300;
    mockRedeem.mockResolvedValue({ ...PAID, coach: { ...COACH, id: 'c2' }, join: { ...PAID.join, coach: { id: 'c2', first_name: 'Eli' }, code: 'TGP-XYZ2345', package: { ...PACKAGE, id: 'p2', name: 'Run' } } });
    await sheetFrom(view, button); await type(view, 'TGP-XYZ2345'); await press(view, 'coach-code-join'); await pass(400);
    expect(packageSays(view)).toBe('TGP-XYZ2345 Run');
    const up = phone.up; await say(first); phone.up = up; await pass(100);
    expect(packageSays(view)).toBe('TGP-XYZ2345 Run');
  });
  it('an iPhone: the late word of a sheet that is still drawn, after "Finish joining" was used and closed, brings no second page', async () => {
    phone.slide = null;
    const view = await open(<><CoachlessHomeSlot part="join" /><FinishJoining /></>);
    await sheetFrom(view, 'coachless-join'); await type(view); await press(view, 'coach-code-join'); await pass(100);
    const word = phone.word!; phone.up = null; await pass(1500);
    await finger(view, 'finish-joining-row'); expect(shows(view, PAGE)).toBe(true);
    phone.slide = 300; await press(view, 'package-close'); await pass(500); expect(free()).toBe(true);
    await say(word); await pass(500);
    expect(drawn(view, PAGE).length).toBe(0);
  });
  it.each(['ios', 'android'])('%s: a join handed over before the tabs are there opens on the first draw, once', async (os) => {
    as(os); presentJoinFrom(PAID);
    const view = await open(<Text>Page</Text>);
    expect(packageSays(view)).toBe('TGP-ABC2345 Strength');
    await press(view, 'package-close'); await pass(1500);
    expect(free()).toBe(true);
  });
  it('an iPhone that refused that page: the next touch brings it, once', async () => {
    another(); presentJoinFrom(PAID);
    const view = await open(<Text>Page</Text>); await pass(1200); phone.up = null;
    await finger(view, 'door'); await pass(100);
    expect([packageSays(view), went.mock.calls.length]).toEqual(['TGP-ABC2345 Strength', 0]);
    await press(view, 'package-close'); await pass(1500);
    expect([free(), view.queryByTestId('window-ask-again')]).toEqual([true, null]);
  });
  it('an iPhone: the chat is left while the sheet of a paid code leaves: "Finish joining" still brings the page', async () => {
    const Leave = () => { const [there, setThere] = useState(true); return <>{there ? <MessagesScreen /> : <FinishJoining />}<Pressable testID="leave" onPress={() => setThere(false)}><Text>Back</Text></Pressable></>; };
    const view = await open(<Leave />);
    await sheetFrom(view, CHAT); await type(view); await press(view, 'coach-code-join'); await pass(100);
    await press(view, 'leave'); await pass(1500);
    expect(free()).toBe(true);
    if (!shows(view, PAGE)) await finger(view, 'finish-joining-row');
    expect(packageSays(view)).toBe('TGP-ABC2345 Strength');
  });
  it('Android: the Back key while the code is on its way changes nothing; the page comes, and Back closes it', async () => {
    as('android'); let answer: (what: object) => void = () => undefined;
    mockRedeem.mockReturnValue(new Promise((r) => { answer = r; }));
    const view = await open(<MessagesScreen />);
    await sheetFrom(view, CHAT); await type(view); await press(view, 'coach-code-join');
    const back = () => say(() => (phone.up!.props as unknown as { onRequestClose: () => void }).onRequestClose());
    await back(); expect(shows(view, CODE)).toBe(true);
    await say(() => answer(PAID)); await later(0);
    expect(packageSays(view)).toBe('TGP-ABC2345 Strength');
    await back(); await later(0); expect(free()).toBe(true);
    await finger(view, CHAT); await later(0); expect(shows(view, CODE)).toBe(true);
    await back(); await later(0); expect(free()).toBe(true);
  });
});

describe('LS 3. the page that says a plan is needed', () => {
  const nothingStuck = async (view: RenderResult) => {
    for (let i = 0; i < 4 && !shows(view, CODE); i += 1) {
      if (shows(view, PLAN)) await press(view, JOIN); else await finger(view, view.queryByTestId(CHAT) ? CHAT : 'door');
      await pass(1500);
    }
    expect(shows(view, CODE)).toBe(true);
  };
  it('an iPhone: two fast taps on "Join a coach" lead on once', async () => {
    const view = await open(<Text>Page</Text>, true);
    await refuse(); await pass(1500); await press(view, JOIN); await pass(60); await press(view, JOIN); await pass(1500);
    expect(went.mock.calls).toEqual([[true]]);
  });
  it('an iPhone: a second 402 between the tap and the word: a tap or two more bring the sheet, nothing is stuck', async () => {
    const view = await open(<Text>Page</Text>);
    await refuse(); await pass(1500); await press(view, JOIN); await pass(100); await refuse(); await pass(1500);
    await nothingStuck(view);
  });
  it('an iPhone: "Not now" and "Join a coach" of the page at once, while the sheet still leaves: nothing is stuck', async () => {
    const view = await open(<Text>Page</Text>);
    await refuse(); await pass(1500); await press(view, 'paywall-close'); await pass(100); await press(view, 'door'); await pass(1500);
    await nothingStuck(view);
  });
  it('an iPhone: a 402 while the sheet for the code leaves with a package: the page of the package comes, then the other one', async () => {
    const view = await open(<MessagesScreen />);
    await sheetFrom(view, CHAT); await type(view); await press(view, 'coach-code-join'); await pass(100); await refuse(); await pass(700);
    expect(packageSays(view)).toBe('TGP-ABC2345 Strength');
    await press(view, 'package-close'); await pass(1500);
    await nothingStuck(view);
  });
  it('an iPhone: the app is left while it waits, and nobody is there any more: the late word leads nowhere', async () => {
    phone.slide = null;
    const view = await open(<Text>Page</Text>, true);
    await refuse(); await pass(1500); await press(view, JOIN); await pass(100);
    const word = phone.word!; await view.unmount(); await say(word); await later(500);
    expect(went).not.toHaveBeenCalled();
  });
  it('an iPhone: the word early, before anything was tapped, and twice: nobody is led anywhere, and the button still works', async () => {
    const view = await open(<Text>Page</Text>, true);
    await refuse(); await pass(1500);
    const said = (phone.up!.props as unknown as { onDismiss: () => void }).onDismiss;
    await say(said); await say(said); await pass(100);
    expect(went).not.toHaveBeenCalled();
    await press(view, JOIN); await pass(1000);
    expect(went.mock.calls).toEqual([[true]]);
  });
  it('an iPhone: the plan-needed page five times in a row, "Join a coach" each time, Cancel each time', async () => {
    const view = await open(<Text>Page</Text>);
    for (let i = 0; i < 5; i += 1) {
      await refuse(); await pass(1500); expect(shows(view, PLAN)).toBe(true);
      await press(view, JOIN); await pass(1000); expect(shows(view, CODE)).toBe(true);
      await press(view, 'coach-code-cancel'); await pass(500); expect(free()).toBe(true);
    }
    expect(went).toHaveBeenCalledTimes(5);
  });
});

describe('LS 4. the button of the chat', () => {
  it.each([0, 20, 200, 290, 310, 990, 1010])('an iPhone, a word after 300 ms: tapped %i ms after Cancel, twice', async (ms) => {
    const view = await open(<MessagesScreen />);
    await sheetFrom(view, CHAT); await press(view, 'coach-code-cancel'); if (ms) await pass(ms);
    await press(view, CHAT); await pass(40); await press(view, CHAT); await pass(700);
    expect([shows(view, CODE), drawn(view, CODE).length]).toEqual([true, 1]);
    await press(view, 'coach-code-cancel'); await pass(600); expect(free()).toBe(true);
  });
  it('an iPhone whose word needs 1,500 ms: after some taps the sheet comes, and Cancel ends it', async () => {
    phone.slide = 1500;
    const view = await open(<MessagesScreen />);
    await sheetFrom(view, CHAT); await press(view, 'coach-code-cancel');
    for (let i = 0; i < 4; i += 1) { await pass(400); await press(view, CHAT); }
    await pass(1700); if (!shows(view, CODE)) await finger(view, CHAT); await pass(600);
    expect([shows(view, CODE), drawn(view, CODE).length]).toEqual([true, 1]);
  });
  it('an iPhone: a plain code, the welcome, Done: the sheet leaves with its welcome and the chat stands', async () => {
    mockRedeem.mockResolvedValue({ ...PAID, status: 'attached', join: null, next: { featured_package: null, packages_available: 0 }, grant: { status: 'active' } });
    const view = await open(<MessagesScreen />);
    await sheetFrom(view, CHAT); await type(view); await press(view, 'coach-code-join'); await pass(200);
    expect(shows(view, 'coach-code-welcome')).toBe(true);
    await press(view, 'coach-code-next-cta'); await pass(100);
    expect([shows(view, 'coach-code-welcome'), drawn(view, 'coach-code-input').length]).toEqual([true, 0]);
    await pass(400);
    expect([free(), drawn(view, CODE).length, drawn(view, PAGE).length, view.queryByTestId(CHAT)]).toEqual([true, 0, 0, null]);
  });
});
