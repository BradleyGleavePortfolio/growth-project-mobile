/**
 * SHEET-AFTER-SHEET-M-2: "Join a coach" always brings the sheet for the code, and the page of the code's package comes when
 * that sheet says itself that it has gone. The real pages through React Native's own Modal; no clock opens anything. From
 * the seats of growth-project-mobile#1205: LO C1 and C2, LS C1 and C2.
 */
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
  messagesApi: { list: async () => { throw { response: { status: 409, data: { code: 'NO_COACH_ASSIGNED' } } }; }, coachReview: async () => ({ data: { coachReviewedAt: null } }), send: jest.fn(), markRead: async () => ({ data: {} }) },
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

describe('1. from the page that says a plan is needed', () => {
  it.each(PHONES)('%s, a window that needs %i ms to leave: the first tap on "Join a coach" brings the sheet for the code, by itself', async (os, ms) => {
    as(os); phone.slide = ms;
    const view = await open(<Text>Page</Text>);
    await refuse(); await pass(1500);
    expect(shows(view, PLAN)).toBe(true);
    await press(view, JOIN); await pass(ms + 200);
    expect([shows(view, CODE), went.mock.calls]).toEqual([true, [[true]]]);
  });
  it('an iPhone that refused that page: its gate, the page, then the sheet for the code, a tap each', async () => {
    mockEntitled.active = true;
    const view = await open(<ProtectedScreen><Modal visible testID="a sheet of the page"><Text>Sheet</Text></Modal></ProtectedScreen>);
    mockEntitled.active = false;
    await refuse(); await pass(3000);
    await finger(view, 'protected-screen-message-coach'); await pass(1000);
    expect(shows(view, PLAN)).toBe(true);
    await press(view, JOIN); await pass(1000);
    expect(shows(view, CODE)).toBe(true);
  });
  it.each(PHONES)('%s, %i ms: from the gate alone, at the first tap', async (os, ms) => {
    as(os); phone.slide = ms;
    const view = await open(<ProtectedScreen><Text>Page</Text></ProtectedScreen>);
    await finger(view, 'protected-screen-message-coach'); await pass(200);
    expect(shows(view, CODE)).toBe(true);
  });
  it('an iPhone whose word never comes: the page is free, its gate leads on, and the late word leads nowhere', async () => {
    phone.slide = null;
    const view = await open(<ProtectedScreen><Text>Page</Text></ProtectedScreen>, true);
    await refuse(); await pass(1500);
    await press(view, JOIN); const late = phone.word!; await pass(3000);
    expect(went).not.toHaveBeenCalled();
    phone.up = null;
    await finger(view, 'protected-screen-message-coach');
    expect(went).toHaveBeenCalledTimes(1);
    await say(late); await pass(100);
    expect(went).toHaveBeenCalledTimes(1);
  });
  it('an iPhone whose word never came: the next time that page is closed with "Not now" it leads nowhere', async () => {
    phone.slide = null;
    const view = await open(<Text>Page</Text>, true);
    await refuse(); await pass(1500); await press(view, JOIN); await pass(100);
    phone.up = null; phone.slide = 300;
    await refuse(); await pass(1500); await press(view, 'paywall-close'); await pass(1000);
    expect(went).not.toHaveBeenCalled();
  });
  it('an iPhone, "Not now": the page is free and the word leads nowhere; the next time its button works', async () => {
    const view = await open(<Text>Page</Text>);
    for (let i = 0; i < 2; i += 1) {
      await refuse(); await pass(1500); await press(view, 'paywall-close'); await pass(1000);
      expect([free(), went.mock.calls.length]).toEqual([true, 0]);
    }
    await refuse(); await pass(1500); await press(view, JOIN); await pass(1000);
    expect(shows(view, CODE)).toBe(true);
  });
  it.each(['ios', 'android', 'web'])('%s: "Message your coach" of a client with a coach leads on in the same tap, as before, and asks for no code', async (os) => {
    as(os); mockMe = { ...mockMe, coach_id: 'c1' };
    const view = await open(<Text>Page</Text>, true);
    await refuse(); await pass(1500);
    if (os === 'ios') { await press(view, JOIN); expect(went.mock.calls).toEqual([[undefined]]); } else expect(drawn(view, JOIN).length).toBe(0); // packages there
  });
  it('the sheet of that page says that it has gone, once, on an iPhone; for a caller that does not ask it is the same sheet', async () => {
    const nothing = () => undefined;
    const sheet = (visible: boolean, onGone?: () => void) => <PaywallSheet visible={visible} onClose={nothing} onSubscribe={nothing} onMessageCoach={nothing} {...(onGone ? { onGone } : {})} />;
    const looks: string[] = [];
    const gone = jest.fn();
    for (const ask of [undefined, gone]) {
      const view = await render(sheet(true, ask)); await later(0);
      const at = [JSON.stringify(view.toJSON())];
      await view.rerender(sheet(false, ask)); at.push(JSON.stringify(view.toJSON()));
      expect(gone).not.toHaveBeenCalled();
      await pass(400); at.push(JSON.stringify(view.toJSON()));
      looks.push(at.join('\n').replace(/"identifier":\d+/g, '"identifier":0'));
      await view.unmount(); phone.up = null;
    }
    expect(looks[1]).toBe(looks[0]);
    expect(gone).toHaveBeenCalledTimes(1);
  });
});

describe('1. on the page with the button', () => {
  it.each(HOSTS)('%s, on an iPhone: the sheet each time, also after Cancel', async (_host, page, button) => {
    const view = await open(page());
    for (let i = 0; i < 3; i += 1) {
      await finger(view, button); await pass(600); expect(shows(view, CODE)).toBe(true);
      await press(view, 'coach-code-cancel'); await pass(320); expect(free()).toBe(true);
    }
  });
  it.each(HOSTS)('%s, on an iPhone: refused, because another window still left: the next tap on the button brings it', async (_host, page, button) => {
    const view = await open(page());
    another(); await press(view, button); await pass(400); phone.up = null; await pass(200);
    expect(shows(view, CODE)).toBe(false);
    await finger(view, button); await pass(100);
    expect(shows(view, CODE)).toBe(true);
  });
  it('the chat, on an iPhone: two fast taps bring one sheet, and it stays', async () => {
    const view = await open(<MessagesScreen />);
    await finger(view, 'messages-no-coach-code'); await pass(60); await press(view, 'messages-no-coach-code'); await pass(1000);
    expect([shows(view, CODE), drawn(view, CODE).length]).toEqual([true, 1]);
  });
  it.each([20, 100, 280])('the chat, on an iPhone: a tap %i ms after Cancel, while the sheet still leaves, brings it as soon as it has gone', async (ms) => {
    const view = await open(<MessagesScreen />);
    await finger(view, 'messages-no-coach-code'); await pass(600);
    await press(view, 'coach-code-cancel'); await pass(ms); await press(view, 'messages-no-coach-code'); await pass(400);
    expect(shows(view, CODE)).toBe(true);
    await press(view, 'coach-code-cancel'); await pass(400); expect(free()).toBe(true); // and Cancel is Cancel again
  });
  it('the chat, on an iPhone whose word never comes: the button still brings the sheet, also after a tap that waited for the word', async () => {
    phone.slide = null;
    const view = await open(<MessagesScreen />);
    for (const waited of [false, true]) {
      await finger(view, 'messages-no-coach-code'); await pass(600);
      await press(view, 'coach-code-cancel'); await pass(100);
      if (waited) await press(view, 'messages-no-coach-code');
      phone.up = null; await pass(1000);
      await finger(view, 'messages-no-coach-code'); await pass(100);
      expect(shows(view, CODE)).toBe(true);
      await press(view, 'coach-code-cancel'); phone.up = null; await pass(1100);
    }
  });
  it('the sheet leaves the chat as it was: what was typed stays on it until it has gone, and the next one is empty', async () => {
    const view = await open(<MessagesScreen />);
    await finger(view, 'messages-no-coach-code'); await pass(600);
    await fireEvent.changeText(view.getByTestId('coach-code-input'), 'TGP-ABC2345'); await pass(100);
    expect(view.getByTestId('coach-code-valid')).toBeTruthy();
    await press(view, 'coach-code-cancel'); await pass(100);
    expect([drawn(view, 'coach-code-valid').length, drawn(view, 'coach-code-input')[0].props.value]).toEqual([1, 'TGP-ABC2345']);
    await pass(400); await finger(view, 'messages-no-coach-code'); await pass(100);
    expect(view.getByTestId('coach-code-input').props.value).toBe('');
  });
  it('two chats, one under another tab: the button of each brings its own sheet', async () => {
    const view = await open(<><MessagesScreen /><MessagesScreen /></>);
    for (const nth of [1, 0, 1]) {
      await finger(view, 'messages-no-coach-code', nth); await pass(600); expect(shows(view, CODE)).toBe(true);
      await press(view, 'coach-code-cancel'); await pass(600); expect(free()).toBe(true);
    }
  });
  it.each(['ios', 'android'])('%s: a second "Join a coach" that leads to the chat, open already, brings the sheet again', async (os) => {
    as(os);
    const view = await open(<Text>Page</Text>);
    for (let i = 0; i < 3; i += 1) {
      await finger(view, 'door'); await pass(600); expect(shows(view, CODE)).toBe(true);
      await press(view, 'coach-code-cancel'); await pass(600); expect(free()).toBe(true);
    }
  });
});

describe('2. the page of a coach code\'s package', () => {
  const join = async (view: RenderResult, button: string) => {
    await finger(view, button); await pass(600);
    await fireEvent.changeText(view.getByTestId('coach-code-input'), 'TGP-ABC2345'); await pass(60);
    await press(view, 'coach-code-join');
  };
  describe.each(HOSTS)('from %s', (_host, page, button) => {
    it.each([[300, PAID], [420, PAID], [900, PAID], [500, FREE]])('an iPhone whose sheet needs %i ms to leave: it comes by itself, when the sheet has gone and not before', async (ms, answer) => {
      phone.slide = ms; mockRedeem.mockResolvedValue(answer);
      const view = await open(page());
      await join(view, button); await pass(ms - 40);
      expect([shows(view, CODE), drawn(view, PAGE).length]).toEqual([true, 0]);
      await pass(80);
      expect([shows(view, PAGE), drawn(view, CODE).length]).toEqual([true, 0]);
      expect(mockMe.coach_id).toBe(answer === FREE ? 'c1' : null);
    });
    it.each(['android', 'web'])('%s: at once', async (os) => {
      as(os);
      const view = await open(page());
      await join(view, button); await later(0);
      expect([shows(view, PAGE), drawn(view, CODE).length]).toEqual([true, 0]);
    });
  });
  it('an iPhone whose word never comes: nothing is stuck, and "Finish joining" brings it at once', async () => {
    phone.slide = null;
    const view = await open(<><MessagesScreen /><FinishJoining /></>);
    await join(view, 'messages-no-coach-code'); await pass(3000);
    expect(drawn(view, PAGE).length).toBe(0);
    phone.up = null;
    await finger(view, 'messages-no-coach-code'); await pass(100);
    expect(shows(view, CODE)).toBe(true);
    await press(view, 'coach-code-cancel'); phone.up = null;
    await finger(view, 'finish-joining-row');
    expect(shows(view, PAGE)).toBe(true);
  });
  it('an iPhone: the sheet leaves busy, as it was: a second Join sends nothing, Cancel takes nothing back', async () => {
    const view = await open(<MessagesScreen />);
    await join(view, 'messages-no-coach-code'); await pass(100);
    expect(drawn(view, 'coach-code-join')[0].props.accessibilityState).toEqual({ disabled: true, busy: true });
    await press(view, 'coach-code-join'); await press(view, 'coach-code-cancel'); await pass(600);
    expect([mockRedeem.mock.calls.length, shows(view, PAGE)]).toEqual([1, true]);
  });
  it.each([['Join', 'coach-code-join', 'press'], ['the go key', 'coach-code-input', 'submitEditing']])('the chat, an iPhone: %s that still meets the sheet as it leaves after Cancel sends nothing; the next sheet joins', async (_what, id, touch) => {
    mockRedeem.mockResolvedValue(FREE);
    const view = await open(<MessagesScreen />);
    await finger(view, 'messages-no-coach-code'); await pass(600);
    await fireEvent.changeText(view.getByTestId('coach-code-input'), 'TGP-ABC2345'); await pass(60);
    await press(view, 'coach-code-cancel'); await pass(100);
    expect(shows(view, CODE)).toBe(true); // it still leaves
    await say(() => { void fireEvent(view.getByTestId(id, { includeHiddenElements: true }), touch); });
    await pass(1500);
    expect([mockRedeem.mock.calls.length, mockMe.coach_id, free()]).toEqual([0, null, true]);
    await join(view, 'messages-no-coach-code'); await pass(600);
    expect([mockRedeem.mock.calls.length, mockMe.coach_id]).toEqual([1, 'c1']);
  });
  it.each(['ios', 'android'])('%s: a code that was used before and is paid: the sheet goes, and no page comes', async (os) => {
    as(os); mockRedeem.mockResolvedValue({ ...FREE, already_attached: true });
    const view = await open(<MessagesScreen />);
    await join(view, 'messages-no-coach-code'); await pass(1500);
    expect([free(), drawn(view, CODE).length, drawn(view, PAGE).length]).toEqual([true, 0, 0]);
  });
  it('a join that fails: the sheet stays and says why, and the next try leads on', async () => {
    const view = await open(<MessagesScreen />);
    mockRedeem.mockRejectedValueOnce(new Error('offline'));
    await join(view, 'messages-no-coach-code'); await pass(100);
    expect([shows(view, 'coach-code-refusal'), drawn(view, 'coach-code-join')[0].props.accessibilityState]).toEqual([true, { disabled: false, busy: false }]);
    await press(view, 'coach-code-join'); await pass(600);
    expect(shows(view, PAGE)).toBe(true);
  });
});
