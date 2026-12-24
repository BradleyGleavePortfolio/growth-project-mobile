/**
 * Review seat, LS lens, round 1 of SHEET-AFTER-SHEET-M. The phone behind React Native's own Modal is the pull request's
 * stand-in (testSupport/phoneWindows). A finger here is one finger: it meets the unseen part when that lies over the page.
 */
import React, { useState } from 'react';
import { Modal, Text } from 'react-native';
import { fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { as, freshPhone, later, phone, say } from '../testSupport/phoneWindows';

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../testSupport/phoneWindows').HOST);
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../storage/mmkv', () => {
  const none = { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined };
  return { cacheStorage: none, prefsStorage: none };
});
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: [] })), post: jest.fn(), delete: jest.fn() },
  messagesApi: { list: async () => { throw { response: { status: 409, data: { code: 'NO_COACH_ASSIGNED' } } }; }, coachReview: async () => ({ data: { coachReviewedAt: null } }), send: jest.fn(), markRead: async () => ({ data: {} }) },
  profileApi: { get: async () => ({ data: {} }) },
  authApi: { attachInviteCode: jest.fn() },
}));
jest.mock('../services/realtime', () => ({ subscribeToMessages: () => () => undefined }));
jest.mock('../services/queryClient', () => ({ queryClient: new (jest.requireActual('@tanstack/react-query').QueryClient)() }));
jest.mock('../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: { messaging_core_v2: false, coachless_home: true } }) }));
const mockMe = { id: 'client-1', email: 'a@example.com', role: 'student', coach_id: null };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockMe }));
jest.mock('../lib/userCache', () => ({ ...jest.requireActual('../lib/userCache'), readUserCacheSync: () => mockMe, readUserCache: async () => mockMe, patchUserCache: async () => undefined }));
jest.mock('../hooks/useBlockedUsersHydration', () => ({ useBlockedUsersHydration: () => ({ serverHydrationComplete: true }) }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../lib/coachSharingNotice', () => ({ useCoachSharingNotice: () => null }));
jest.mock('expo-clipboard', () => ({ setStringAsync: async () => undefined }));
const mockEntitled = { active: false };
jest.mock('../api/clientPaymentsApi', () => ({ clientPaymentsApi: { getEntitlement: async () => ({ ok: true, data: mockEntitled }), getPackages: async () => ({ ok: true, data: [] }) } }));
const mockJoined = {
  status: 'checkout_required', already_attached: false, coach: { id: 'c1', name: 'Dana', photo_url: null, business_name: null, bio: null },
  next: { featured_package: null, packages_available: 1 }, grant: null, replayed: false,
  join: {
    status: 'checkout_required', grant_mode: 'none', coach: { id: 'c1', first_name: 'Dana' }, code: 'TGP-ABC2345',
    package: { id: 'p1', name: 'Strength', amount_cents: 9900, currency: 'usd', billing_type: 'one_time', interval: null, interval_count: 1, recurring_amount_cents: null, recurring_interval: null, recurring_interval_count: null, trial_days: 0, is_free: false },
  },
};
jest.mock('../api/coachlessApi', () => ({
  ...jest.requireActual('../api/coachlessApi'), checkCoachCode: async () => ({ valid: true, coach: mockJoined.coach }), redeemCoachCode: async () => mockJoined,
}));
jest.mock('../screens/join/JoinPackageScreen', () => { const { Text: T } = jest.requireActual('react-native'); return { __esModule: true, default: () => <T testID="package-page">Package</T> }; });
let mockParams: { openCoachCode?: boolean } | undefined;
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ key: 'messages', name: 'Messages', params: mockParams }),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn(), setParams: jest.fn(), addListener: () => () => undefined, getParent: () => ({ navigate: jest.fn() }) }),
  useFocusEffect: (cb: () => void | (() => void)) => { jest.requireActual('react').useEffect(() => cb(), [cb]); },
}));

import { AskAgain, useNextWindow } from '../hooks/useNextWindow';
import { queryClient } from '../services/queryClient';
import { EntitlementProvider } from '../entitlements/EntitlementProvider';
import { ProtectedScreen } from '../entitlements/ProtectedScreen';
import { entitlementEvents } from '../entitlements/entitlementEvents';
import CoachCodeSheet from '../components/coachless/CoachCodeSheet';
import JoinPackageHost from '../components/join/JoinPackageHost';
import MessagesScreen from '../screens/client/MessagesScreen';

/** Whether the window that holds this part is the one the phone shows. */
type Node = { parent: Node | null; type: unknown; props: Record<string, unknown> };
const shows = (view: RenderResult, id: string) => {
  let at = view.queryByTestId(id, { includeHiddenElements: true }) as unknown as Node | null;
  while (at && at.type !== 'RCTModalHostView') at = at.parent;
  return !!at && !!phone.up && (phone.up.props as unknown as { identifier: number }).identifier === at.props.identifier;
};
/** One finger on a button of the page under every window. */
const finger = async (view: RenderResult, id: string) => {
  expect(phone.up).toBeNull();
  const over = view.queryByTestId('window-ask-again');
  if (over) await fireEvent(over, 'touchEnd'); else await fireEvent.press(view.getByTestId(id));
  await later(0);
};
/** The clock in steps of 20 ms, each drawn: what a phone draws in between is drawn here too. */
const pass = async (ms: number) => { for (let gone = 0; gone < ms; gone += 20) await later(20); };
const refuse = () => say(() => entitlementEvents.emitRequired({ status: 402, code: 'CLIENT_ENTITLEMENT_REQUIRED', message: 'Choose a plan to continue.' }));

beforeEach(() => { freshPhone(); mockParams = undefined; mockEntitled.active = false; });

describe('1. a coach code for a package, through the real code sheet', () => {
  const Page = () => {
    const [open, setOpen] = useState(true);
    return (
      <>
        {open ? <CoachCodeSheet visible debounceMs={0} onClose={() => setOpen(false)} onAttached={() => undefined} onChoosePlan={() => undefined} onMessageCoach={() => undefined} /> : null}
        <JoinPackageHost />
      </>
    );
  };
  // Red at 420 and 500 (C1): the host counts its 400 ms from before the sheet begins to close.
  it.each([300, 380, 420, 500])('an iPhone whose sheet needs %i ms to leave: the package page comes by itself', async (slide) => {
    phone.slide = slide;
    const view = await render(<EntitlementProvider><Page /></EntitlementProvider>);
    await fireEvent.changeText(view.getByTestId('coach-code-input'), 'TGP-ABC2345');
    await later(50);
    await say(() => { void fireEvent.press(view.getByTestId('coach-code-join')); });
    await pass(3000);
    expect(shows(view, 'package-page')).toBe(true);
  });
});

describe('2. "Join a coach" on the page that says a plan is needed, a person without a coach', () => {
  const PageSheet = () => <Modal visible testID="a sheet of the page"><Text>Sheet</Text></Modal>;
  const App = ({ page }: { page: React.ReactElement }) => {
    const [at, setAt] = useState<'page' | 'messages'>('page');
    return (
      <QueryClientProvider client={queryClient}><EntitlementProvider onMessageCoach={(openCoachCode) => { mockParams = openCoachCode === true ? { openCoachCode: true } : undefined; setAt('messages'); }}>
        {at === 'messages' ? <MessagesScreen /> : page}
      </EntitlementProvider></QueryClientProvider>
    );
  };
  // Red on ios (C2): on main too, but the case after it is green there.
  it.each(['ios', 'android'])('%s: the sheet for the code comes, or at least the button of the page it leads to brings it', async (os) => {
    as(os);
    const view = await render(<App page={<Text>Page</Text>} />);
    await later(0); await refuse(); await pass(1500);
    expect(shows(view, 'paywall-sheet')).toBe(true);
    await fireEvent.press(view.getByTestId('paywall-message-coach'));
    await pass(3000);
    const byItself = shows(view, 'coach-code-sheet');
    if (!byItself) { await finger(view, 'messages-no-coach-code'); await pass(3000); }
    expect([byItself, shows(view, 'coach-code-sheet')]).toEqual([true, true]);
  });
  it('an iPhone that refused the plan-needed page: the button of the locked page behind it leads to the code sheet, as on main', async () => {
    mockEntitled.active = true;
    const view = await render(<App page={<ProtectedScreen><PageSheet /></ProtectedScreen>} />);
    await later(0); mockEntitled.active = false;
    await refuse(); await pass(3000);
    expect(view.getByTestId('protected-screen-coach-managed')).toBeTruthy();
    await finger(view, 'protected-screen-message-coach');
    if (shows(view, 'paywall-sheet')) await fireEvent.press(view.getByTestId('paywall-message-coach'));
    await pass(3000);
    if (!shows(view, 'coach-code-sheet')) { await finger(view, 'messages-no-coach-code'); await pass(3000); }
    expect(shows(view, 'coach-code-sheet')).toBe(true);
  });
});

describe('3. the part that asks again', () => {
  const Own = ({ asked }: { asked: boolean }) => {
    const [n, setN] = useState(0);
    return <><AskAgain asked={asked} again={() => setN((x) => x + 1)} /><Modal key={n} visible={asked} testID="own"><Text>Own</Text></Modal></>;
  };
  // Red (N1): the second counts from the asking to the lifting of the finger.
  it('a finger that came down before the window did, and is lifted after the first second, does not take the window away', async () => {
    const view = await render(<Own asked />);
    expect(phone.up?.props.testID).toBe('own');
    await later(1200);
    const over = view.queryByTestId('window-ask-again');
    if (over) await fireEvent(over, 'touchEnd');
    await later(3000);
    expect(phone.up?.props.testID).toBe('own');
  });
  // Red (N1): it asks once.
  it('refused a second time as well (the touch came while a window still left): the next touch brings it', async () => {
    const view = await render(<Own asked={false} />);
    phone.up = { props: { visible: true, testID: 'another' } };
    await view.rerender(<Own asked />);
    await later(2000);
    await fireEvent(view.getByTestId('window-ask-again'), 'touchEnd'); // still there
    phone.up = null;
    await later(2000);
    const over = view.queryByTestId('window-ask-again');
    if (over) await fireEvent(over, 'touchEnd');
    await later(0);
    expect((phone.up as { props: { testID?: string } } | null)?.props.testID).toBe('own');
  });
  it('asked for, dropped before the first second, asked for again: a new first second', async () => {
    const view = await render(<Own asked />);
    await later(900);
    await view.rerender(<Own asked={false} />); await later(600);
    await view.rerender(<Own asked />); await later(200);
    await fireEvent(view.getByTestId('window-ask-again'), 'touchEnd'); await later(500);
    expect(phone.up?.props.testID).toBe('own');
    await view.rerender(<Own asked={false} />); await later(600);
    expect([phone.up, view.queryByTestId('window-ask-again')]).toEqual([null, null]);
  });
});

describe('4. useNextWindow by itself', () => {
  const log: string[] = [];
  let w: ReturnType<typeof useNextWindow<string>>;
  const Menu = () => { w = useNextWindow<string>(); return <Modal key={w.opening} visible={w.visible} onDismiss={w.onGone} testID="menu"><Text>{w.of}</Text></Modal>; };
  beforeEach(() => { log.length = 0; });
  it('the page goes away while its window leaves: the word that comes then runs nothing', async () => {
    phone.slide = null;
    const view = await render(<Menu />);
    await say(() => w.open('a')); await later(600);
    await say(() => w.close(() => log.push('a')));
    const word = phone.word!;
    await view.unmount();
    await say(word); await later(1000);
    expect(log).toEqual([]);
  });
  it('fifty rounds of open, close with what comes next: fifty times, once each, never while the window is there', async () => {
    await render(<Menu />);
    for (let i = 0; i < 50; i += 1) {
      await say(() => w.open(String(i))); await later(400);
      await say(() => w.close(() => log.push(`${i}${phone.up ? ' over a window' : ''}`))); await later(301);
    }
    expect(log).toEqual(Array.from({ length: 50 }, (_, i) => String(i)));
  });
  it('closed twice with two different things to do: the first one runs, once', async () => {
    await render(<Menu />);
    await say(() => w.open('a')); await later(600);
    await say(() => { w.close(() => log.push('first')); w.close(() => log.push('second')); }); await later(600);
    expect(log).toEqual(['first']);
  });
  it.each(['android', 'web'])('%s: closed in the very tap that opened it, and opened again at once', async (os) => {
    as(os);
    await render(<Menu />);
    await say(() => { w.open('a'); w.close(() => log.push('a')); w.open('b'); }); await later(0);
    expect([log, w.of, phone.up?.props.testID]).toEqual([['a'], 'b', 'menu']);
  });
});
