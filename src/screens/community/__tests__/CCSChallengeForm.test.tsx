/**
 * COACH-CHALLENGE-START-M, part 1 ("coach starts challenge - style B", #ALM-E205; pages challenge_B2_pick, B3_form and
 * B7_change): a coach starts a challenge and changes one, through the real coach Community stack, the real hooks and the
 * real wire files. Only the HTTP edge, the phone's own calendar, the theme, icons, the device store, the signed-in coach,
 * haptics, the terms gate and the stack's other pages are stand-ins. Names and ids are made up. Today is Thursday,
 * October 1, 2026 unless a case says otherwise; every day is a day of the phone.
 */
import React from 'react';
import { Keyboard, Platform, TextInput } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockPatch = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
    patch: (...a: unknown[]) => mockPatch(...a),
    put: async () => ({ data: {} }), delete: async () => ({ data: {} }),
  },
  coachApi: { getClients: async () => ({ data: [] }) },
}));
const mockFlags: Record<string, unknown> = {};
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  for (const [k, v] of Object.entries(actual.featureFlags)) mockFlags[k] = typeof v === 'boolean' ? true : v;
  return { ...actual, featureFlags: mockFlags };
});
const mockTheme = () => {
  const tokens = jest.requireActual('../../../theme/tokens');
  return { colors: jest.requireActual('../../../constants/colors').default, tokens: tokens.default, semanticColors: tokens.lightTokens, colorScheme: 'light', isDark: false };
};
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme() }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => mockTheme(), LightTheme: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), addBreadcrumb: jest.fn() }));
jest.mock('../../../storage/mmkv', () => ({
  cacheStorage: { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined, getAllKeys: async () => [] },
  prefsStorage: { getString: () => undefined },
}));
jest.mock('../../../hooks/useCurrentUser', () => ({
  ...jest.requireActual('../../../hooks/useCurrentUser'),
  useCurrentUser: () => ({ id: 'coach-sam', role: 'coach', name: 'Sam Rivera', firstName: 'Sam', coach_id: null }),
}));
const mockHaptics = { selection: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), lightImpact: jest.fn() };
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: mockHaptics }));
jest.mock('../../../ui/pickers/PhonePicker', () => ({ PhonePicker: (props: object) => require('react').createElement(require('react-native').View, props) }));
jest.mock('../../../components/community/CommunityTermsGate', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
{
  const fs = jest.requireActual('fs');
  const path = jest.requireActual('path');
  const source: string = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'navigation', 'CoachCommunityNavigator.tsx'), 'utf8');
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '\.\.\/(screens\/[^']+)'/gm)) {
    const modulePath = match[1] as string;
    if (modulePath.endsWith('/CoachChallengeEditScreen')) continue;
    const label = modulePath.split('/').pop() as string;
    // The form takes its "24 members" from the K2 Cohorts page.
    const named = label === 'CoachCommunityInboxScreen' ? () => ({ membersLabel: jest.requireActual('../CoachCommunityInboxScreen').membersLabel }) : () => ({});
    jest.doMock(`../../../${modulePath}`, () => ({ __esModule: true, ...named(), default: function Screen() { return require('react').createElement(require('react-native').Text, null, label); } }));
  }
}

jest.useFakeTimers({
  now: new Date(2026, 9, 1, 9, 41), advanceTimers: true, doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame',
    'requestIdleCallback', 'cancelIdleCallback', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'],
});

/* eslint-disable @typescript-eslint/no-var-requires */
const CoachCommunityNavigator = require('../../../navigation/CoachCommunityNavigator').default;
const { homeMenu } = require('../../../components/community/coach/CoachHomeSheets');
/* eslint-enable @typescript-eslint/no-var-requires */

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1), EVERYONE = uuid(12), PROGRAM = uuid(13), OPEN = uuid(14), CHALLENGE = uuid(50);
const space = (id: string, name: string, more: Record<string, unknown> = {}) => ({
  id, workspace_id: WS, name, is_default_space: false, kind: 'chat', posting_policy: 'all', visibility: 'clients', member_count: 24, unread_count: 0, parent_id: null, sort_order: 0, ...more,
});
const SPACES = [
  space(uuid(11), 'Announcements', { kind: 'announcement', posting_policy: 'coach', is_default_space: true }),
  space(EVERYONE, 'Everyone', { is_default_space: true, sort_order: 1 }),
  space(uuid(15), 'Spring 8-week program', { kind: 'section', sort_order: 2 }),
  space(PROGRAM, 'Program chat', { member_count: 1, parent_id: uuid(15) }),
  space(OPEN, 'Morning Mobility', { visibility: 'public', sort_order: 3 }),
];
/** 0:00 of a day of this phone, as the wire has it. */
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d).toISOString();
const running = (more: Record<string, unknown> = {}) => ({
  id: CHALLENGE, workspace_id: WS, cohort_id: EVERYONE, created_by_user_id: uuid(2), title: '12 sessions in October', description: 'Twelve sessions, any kind. Who is in?',
  status: 'active', starts_at: at(2026, 10, 1), ends_at: at(2026, 11, 1), metric_key: null, target_value: 12, unit: 'sessions', leaderboard_enabled: false,
  created_at: at(2026, 10, 1), updated_at: at(2026, 10, 1), archived: false, joined_count: 0, created_by: { first_name: 'Sam', is_coach: true }, space: { id: EVERYONE, name: 'Everyone' }, ...more,
});
const refused = (status: number, code?: string) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, config: {}, response: { status, data: code ? { code } : {} } });
const offline = () => Object.assign(new Error('Network Error'), { isAxiosError: true, config: {} });

let http: Record<string, unknown> = {};
const ref = createNavigationContainerRef<ParamListBase>();
const Root = createNativeStackNavigator();
type View = Awaited<ReturnType<typeof render>>;
/** Every read is answered and drawn: it counts turns, not time, as `allAnswered` of #1337 does; two still ones in a row are the end. */
async function allAnswered(client: QueryClient) {
  for (let turn = 1, still = 0; still < 2; turn += 1) {
    if (turn > 1000) throw new Error('A read is never answered.');
    await act(() => new Promise<void>((told) => { notifyManager.schedule(() => told()); }));
    still = client.isFetching() ? 0 : still + 1;
  }
}
let lastClient: QueryClient;
async function open(params?: { challengeId: string }): Promise<View> {
  const qc = lastClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  const view = await render(
    <QueryClientProvider client={qc}>
      <NavigationContainer ref={ref}>
        <Root.Navigator screenOptions={{ headerShown: false }}><Root.Screen name="CommunityStack" component={CoachCommunityNavigator} /></Root.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachChallengeEdit', params }); });
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachChallengeEdit'));
  await waitFor(() => expect(view.queryByTestId('challenge-loading')).toBeNull());
  await allAnswered(qc); // the spaces are there
  return view;
}
const press = (view: View, id: string) => act(async () => { fireEvent.press(view.getByTestId(id)); });
const type = (view: View, id: string, text: string) => act(async () => { fireEvent.changeText(view.getByTestId(id), text); });
const leave = (view: View, id: string) => act(async () => { fireEvent(view.getByTestId(id), 'blur'); });
const off = (view: View, id: string) => view.getByTestId(id).props.accessibilityState?.disabled === true;
const checked = (view: View, id: string) => view.getByTestId(id).props.accessibilityState?.checked === true;
const name = (view: View) => view.getByTestId('challenge-name').props.accessibilityLabel.replace('Change the name, ', '');
const dates = (view: View) => view.getByTestId('challenge-dates').props.accessibilityLabel.replace('Pick dates, ', '');
/** The phone's calendar: a day is picked, then it closes (Android's window does both at once, an iPhone's Done the second). */
const pick = async (view: View, day: Date) => {
  await act(async () => { view.getByTestId('challenge-picker').props.onPicked(day); view.getByTestId('challenge-picker').props.onClose(); });
};
/** The fields that were asked to take the caret. */
const carets = () => (TextInput as unknown as { prototype: { focus: jest.Mock } }).prototype.focus.mock.instances.map((f) => (f as { props: { testID: string } }).props.testID);
const STARTED = `/community/workspaces/${WS}/challenges`;
const sent = () => { expect(mockPost).toHaveBeenCalledTimes(1); expect(mockPost.mock.calls[0][0]).toBe(STARTED); return mockPost.mock.calls[0][1]; };
const changed = () => { expect(mockPatch).toHaveBeenCalledTimes(1); expect(mockPatch.mock.calls[0][0]).toBe(`/community/challenges/${CHALLENGE}`); return mockPatch.mock.calls[0][1]; };
const TWELVE = {
  title: '12 sessions in October', description: 'Twelve sessions, any kind. Who is in?', cohort_id: EVERYONE, starts_at: at(2026, 10, 1), ends_at: at(2026, 11, 1),
  target_value: 12, unit: 'sessions', leaderboard_enabled: false,
};
const bare = (n: number, unit: string, title: string) => {
  const { description: _said, ...rest } = TWELVE;
  return { ...rest, title, target_value: n, unit };
};

beforeEach(() => {
  jest.setSystemTime(new Date(2026, 9, 1, 9, 41));
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  http = { '/community/cohorts': { cohorts: SPACES }, [`/community/challenges/${CHALLENGE}`]: { challenge: running(), participation: null } };
  mockGet.mockReset().mockImplementation(async (url: string) => {
    if (http[url] instanceof Error) throw http[url];
    if (!(url in http)) throw refused(404);
    return { data: http[url], headers: {} };
  });
  mockPost.mockReset().mockResolvedValue({ data: { challenge: running(), participation: null } });
  mockPatch.mockReset().mockResolvedValue({ data: { challenge: running(), participation: null } });
  (TextInput as unknown as { prototype: { focus: jest.Mock } }).prototype.focus.mockClear();
  Object.values(mockHaptics).forEach((f) => f.mockReset());
});
afterEach(() => jest.restoreAllMocks());

describe('the door', () => {
  it('no page with the challenges switch off', async () => {
    for (const flags of [{ communityChallenges: false }]) {
      Object.assign(mockFlags, { communityChallenges: true, communityHomeV2: true, communitySpaceChat: true }, flags);
      const view = await render(
        <QueryClientProvider client={new QueryClient()}>
          <NavigationContainer ref={ref}>
            <Root.Navigator><Root.Screen name="CommunityStack" component={CoachCommunityNavigator} /></Root.Navigator>
          </NavigationContainer>
        </QueryClientProvider>,
      );
      expect((ref.getRootState().routes[0].state as { routeNames: string[] }).routeNames).not.toContain('CoachChallengeEdit');
      await view.unmount();
    }
  });

  it('the sheet behind the community\'s name has its row after Events, and only where a challenge can be started', () => {
    const pages = ['CoachCommunityInbox', 'CoachCommunityEvents', 'CoachCommunityModeration', 'CoachCommunityEditLayout', 'CoachChallengeEdit'];
    const rows = (starts?: boolean) => homeMenu(pages, { inbox: 0, reports: 0 }, undefined, starts).map((r: { words: string }) => r.words);
    expect(rows(true)).toEqual(['Inbox', 'Events', 'Start a challenge', 'Reports', 'Edit layout']);
    expect(rows()).toEqual(['Inbox', 'Events', 'Reports', 'Edit layout']);
  });
});

describe('B2, the ready ones', () => {
  it('opens on 12 sessions in this month, in Everyone, with its sentence and the board off; one tap sends exactly that, with a key', async () => {
    const view = await open();
    await waitFor(() => expect(view.getByText('Everyone')).toBeTruthy());
    expect(view.getByText('24 members')).toBeTruthy();
    expect(checked(view, 'challenge-tile-sessions')).toBe(true);
    expect(view.getByTestId('challenge-tile-steps').props.accessibilityLabel).toBe('200,000 steps');
    expect(name(view)).toBe('12 sessions in October');
    expect(dates(view)).toBe('Oct 1 to Oct 31');
    expect(checked(view, 'challenge-length-month')).toBe(true);
    expect(checked(view, 'challenge-board')).toBe(false);
    await press(view, 'challenge-send');
    expect(sent()).toEqual(TWELVE);
    expect(mockPost.mock.calls[0][2].headers['Idempotency-Key']).toEqual(expect.any(String));
  });

  it.each([
    ['steps', bare(200_000, 'steps', '200,000 steps in October')],
    ['active minutes', bare(300, 'active minutes', '300 active minutes in October')],
    ['early nights', bare(20, 'early nights', '20 early nights in October')],
    ['meals at home', bare(25, 'meals at home', '25 meals at home in October')],
  ])('the tile of %s fills number, unit and name; there is no sentence, so none is sent', async (unit, body) => {
    const view = await open();
    await press(view, `challenge-tile-${unit}`);
    expect(checked(view, `challenge-tile-${unit}`)).toBe(true);
    expect(checked(view, 'challenge-tile-sessions')).toBe(false);
    expect(view.getByText('Add a few words')).toBeTruthy();
    await press(view, 'challenge-send');
    expect(sent()).toEqual(body);
  });

  it('B3, "Your own": the unit is a field with the caret in it, at most 40 letters; the button waits for a word', async () => {
    const view = await open();
    await press(view, 'challenge-tile-own');
    expect(view.getByTestId('challenge-unit-field').props.maxLength).toBe(40);
    expect(carets()).toEqual(['challenge-unit-field']);
    expect(off(view, 'challenge-send')).toBe(true);
    await press(view, 'challenge-goal');
    await type(view, 'challenge-goal-field', '500');
    await type(view, 'challenge-unit-field', 'push-ups ');
    await press(view, 'challenge-length-two');
    expect(name(view)).toBe('500 push-ups in 2 weeks');
    expect(dates(view)).toBe('Oct 1 to Oct 14');
    await press(view, 'challenge-send');
    expect(sent()).toEqual({ ...bare(500, 'push-ups', '500 push-ups in 2 weeks'), ends_at: at(2026, 10, 15) });
  });

  it('the unit opens a sheet with the five and Your own', async () => {
    const view = await open();
    await press(view, 'challenge-unit');
    expect(view.getByText('What counts')).toBeTruthy();
    expect(checked(view, 'challenge-pick-sessions')).toBe(true);
    for (const unit of ['steps', 'active minutes', 'early nights', 'own']) expect(view.getByTestId(`challenge-pick-${unit}`)).toBeTruthy();
    await press(view, 'challenge-pick-meals at home');
    expect(name(view)).toBe('12 meals at home in October');
    // Not one of the ready ones: 12, not 25.
    expect(checked(view, 'challenge-tile-meals at home')).toBe(false);
  });

  it('Your own from that sheet: the caret goes in once the phone says the sheet has gone, or an iPhone would lose the keyboard', async () => {
    const view = await open();
    await press(view, 'challenge-unit');
    let modal = view.getByTestId('challenge-sheet').parent as { props: { onDismiss?: () => void }; parent: unknown } | null;
    while (modal && !modal.props.onDismiss) modal = modal.parent as typeof modal;
    await press(view, 'challenge-pick-own');
    expect(view.getByTestId('challenge-unit-field')).toBeTruthy();
    expect(carets()).toEqual([]);
    await act(async () => { modal?.props.onDismiss?.(); });
    expect(carets()).toEqual(['challenge-unit-field']);
  });
});

describe('the goal', () => {
  it('one step up from 12, 300 and 200,000 is 13, 310 and 210,000; one step down again is where it was', async () => {
    const view = await open();
    for (const [unit, up, back] of [['sessions', '13', '12'], ['active minutes', '310', '300'], ['steps', '210,000', '200,000']]) {
      await press(view, `challenge-tile-${unit}`);
      await press(view, 'challenge-more');
      expect(name(view)).toBe(`${up} ${unit} in October`);
      await press(view, 'challenge-less');
      expect(name(view)).toBe(`${back} ${unit} in October`);
    }
  });

  it('a step closes a field that stands open, or the keyboard would stay over the page', async () => {
    const view = await open();
    const closes = jest.spyOn(Keyboard, 'dismiss');
    await press(view, 'challenge-more');
    expect(closes).toHaveBeenCalledTimes(1);
  });

  it('down to 1 and up to 9,999,999, never past them; from 1,050 down is 1,000, then 990', async () => {
    const view = await open();
    const goal = async (typed: string) => { await press(view, 'challenge-goal'); await type(view, 'challenge-goal-field', typed); await leave(view, 'challenge-goal-field'); };
    await goal('1');
    expect(off(view, 'challenge-less')).toBe(true);
    await goal('9,999,999');
    expect(name(view)).toBe('9,999,999 sessions in October');
    expect(off(view, 'challenge-more')).toBe(true);
    await goal('1050');
    await press(view, 'challenge-less');
    expect(name(view)).toBe('1,000 sessions in October');
    await press(view, 'challenge-less');
    expect(name(view)).toBe('990 sessions in October');
  });

  it('typed: whole numbers only; while the field holds none the button waits, and left empty the number before comes back', async () => {
    const view = await open();
    await press(view, 'challenge-goal');
    // By the command: a box that comes with autoFocus does not mark its old number on an iPhone, so 12 and a typed 5 would be 125.
    expect(carets()).toEqual(['challenge-goal-field']);
    expect(view.getByTestId('challenge-goal-field').props.selectTextOnFocus).toBe(true);
    await type(view, 'challenge-goal-field', '1.5x');
    expect(view.getByTestId('challenge-goal-field').props.value).toBe('15');
    await type(view, 'challenge-goal-field', '0');
    expect(off(view, 'challenge-send')).toBe(true);
    await leave(view, 'challenge-goal-field');
    expect(name(view)).toBe('15 sessions in October');
    expect(off(view, 'challenge-send')).toBe(false);
  });
});

describe('the name and the words', () => {
  it('a typed name stays whatever is picked after it, at most 160 letters; emptied, it writes itself again', async () => {
    const view = await open();
    await press(view, 'challenge-name');
    expect(view.getByTestId('challenge-name-field').props.maxLength).toBe(160);
    await type(view, 'challenge-name-field', '  Move with me ');
    await leave(view, 'challenge-name-field');
    await press(view, 'challenge-tile-steps');
    expect(name(view)).toBe('Move with me');
    await press(view, 'challenge-send');
    expect(sent().title).toBe('Move with me');
  });
  it('emptied, the name writes itself again', async () => {
    const view = await open();
    await press(view, 'challenge-name');
    await type(view, 'challenge-name-field', 'Move');
    await type(view, 'challenge-name-field', ' ');
    await leave(view, 'challenge-name-field');
    await press(view, 'challenge-more');
    expect(name(view)).toBe('13 sessions in October');
  });

  it('the ready sentence stands only while it is 12 sessions; words of the coach\'s own stay', async () => {
    const view = await open();
    const START = 'Twelve sessions, any kind. Who is in?';
    expect(view.getByText(START)).toBeTruthy();
    await press(view, 'challenge-more');
    expect(view.queryByText(START)).toBeNull();
    expect(view.getByText('Add a few words')).toBeTruthy();
    await press(view, 'challenge-less');
    expect(view.getByText(START)).toBeTruthy();
    await press(view, 'challenge-words');
    expect(view.getByTestId('challenge-words-field').props.maxLength).toBe(4000);
    await type(view, 'challenge-words-field', 'Walks count.');
    await leave(view, 'challenge-words-field');
    await press(view, 'challenge-more');
    expect(view.getByText('Walks count.')).toBeTruthy();
    await press(view, 'challenge-send');
    expect(sent()).toEqual({ ...bare(13, 'sessions', '13 sessions in October'), description: 'Walks count.' });
  });
});

describe('how long', () => {
  it.each([
    ['on the 1st', new Date(2026, 9, 1), 'October', 'Oct 1 to Oct 31', at(2026, 10, 1), at(2026, 11, 1)],
    ['on the 18th, 14 days left', new Date(2026, 9, 18), 'October', 'Oct 18 to Oct 31', at(2026, 10, 18), at(2026, 11, 1)],
    ['on the 20th, 12 days left: the next one, from its 1st', new Date(2026, 9, 20), 'November', 'Nov 1 to Nov 30', at(2026, 11, 1), at(2026, 12, 1)],
    ['late in December', new Date(2026, 11, 27), 'January', 'Jan 1 to Jan 31', at(2027, 1, 1), at(2027, 2, 1)],
  ])('the month %s', async (_when, today, month, words, starts, ends) => {
    jest.setSystemTime(new Date(today.getFullYear(), today.getMonth(), today.getDate(), 21, 30));
    const view = await open();
    expect(view.getByTestId('challenge-length-month').props.accessibilityLabel).toBe(month);
    expect(dates(view)).toBe(words);
    expect(name(view)).toBe(`12 sessions in ${month}`);
    await press(view, 'challenge-send');
    expect(sent()).toEqual(expect.objectContaining({ starts_at: starts, ends_at: ends }));
  });

  it('2 weeks are 14 days with today, 4 weeks 28', async () => {
    const view = await open();
    await press(view, 'challenge-length-two');
    expect(dates(view)).toBe('Oct 1 to Oct 14');
    await press(view, 'challenge-length-four');
    expect(dates(view)).toBe('Oct 1 to Oct 28');
    expect(name(view)).toBe('12 sessions in 4 weeks');
  });

  it('the dates: first day, then last day; then no length is on and the name says none', async () => {
    const view = await open();
    await press(view, 'challenge-dates');
    expect(view.getByText('First day')).toBeTruthy();
    expect(view.getByTestId('challenge-picker').props.minDay).toEqual(new Date(2026, 9, 1));
    await pick(view, new Date(2026, 9, 5, 14, 30));
    expect(view.getByText('Last day')).toBeTruthy();
    await pick(view, new Date(2026, 9, 18, 14, 30));
    expect(view.queryByTestId('challenge-picker')).toBeNull();
    expect(dates(view)).toBe('Oct 5 to Oct 18');
    for (const l of ['two', 'four', 'month']) expect(checked(view, `challenge-length-${l}`)).toBe(false);
    expect(name(view)).toBe('12 sessions');
    await press(view, 'challenge-send');
    expect(sent()).toEqual({ ...TWELVE, title: '12 sessions', starts_at: at(2026, 10, 5), ends_at: at(2026, 10, 19) });
  });

  it('a last day that is not after the first is refused: the words say so and the button waits', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const view = await open();
    await press(view, 'challenge-dates');
    await pick(view, new Date(2026, 10, 5));
    // The last day's window opens on a day after the first and lets nobody pick one before it.
    expect(view.getByTestId('challenge-picker').props.minDay).toEqual(new Date(2026, 10, 6));
    expect(view.getByTestId('challenge-picker').props.value).toEqual(new Date(2026, 10, 6));
    await act(async () => { view.getByTestId('challenge-picker').props.onClose(); }); // closed with no answer
    expect(view.getByText('Pick a last day after the first day.')).toBeTruthy();
    expect(off(view, 'challenge-send')).toBe(true);
    await press(view, 'challenge-send');
    expect(mockPost).not.toHaveBeenCalled();
    await press(view, 'challenge-length-two');
    expect(view.queryByText('Pick a last day after the first day.')).toBeNull();
    expect(off(view, 'challenge-send')).toBe(false);
  });

  it('Android: a first window that is closed with no answer changes nothing and opens no second', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const view = await open();
    await press(view, 'challenge-dates');
    await act(async () => { view.getByTestId('challenge-picker').props.onClose(); });
    expect(view.queryByTestId('challenge-picker')).toBeNull();
    expect(checked(view, 'challenge-length-month')).toBe(true);
  });
});

describe('the space and the board', () => {
  it('the sheet lists the coach\'s spaces and no section (it has no chat); one member is "1 member"', async () => {
    const view = await open();
    await press(view, 'challenge-space');
    expect(view.getByText('Where')).toBeTruthy();
    expect(view.queryByText('Spring 8-week program')).toBeNull();
    expect(checked(view, `challenge-pick-${EVERYONE}`)).toBe(true);
    await press(view, `challenge-pick-${PROGRAM}`);
    expect(view.getByText('1 member')).toBeTruthy();
    await press(view, 'challenge-board');
    await press(view, 'challenge-send');
    expect(sent()).toEqual({ ...TWELVE, cohort_id: PROGRAM, leaderboard_enabled: true });
  });

  it('a picked space that is gone by then is not quietly Everyone: the button waits for a new pick', async () => {
    const view = await open();
    await press(view, 'challenge-space');
    http['/community/cohorts'] = { cohorts: SPACES.filter((c) => c.id !== PROGRAM) };
    await press(view, `challenge-pick-${PROGRAM}`);
    await act(async () => { void lastClient.refetchQueries(); });
    await allAnswered(lastClient);
    expect(view.getByTestId('challenge-space').props.accessibilityLabel).toBe('Where');
    expect(off(view, 'challenge-send')).toBe(true);
  });

  it('no space Everyone: nothing is picked for the coach, and the button waits', async () => {
    http['/community/cohorts'] = { cohorts: SPACES.map((c) => (c.id === EVERYONE ? { ...c, posting_policy: 'coach' } : c)) };
    const view = await open();
    expect(view.getByTestId('challenge-space').props.accessibilityLabel).toBe('Where');
    expect(off(view, 'challenge-send')).toBe(true);
  });

  it('spaces that did not load say so, and a tap reads them again', async () => {
    http['/community/cohorts'] = refused(503);
    const view = await open();
    await waitFor(() => expect(view.getByText('Your community did not load. Check your connection, then try again.')).toBeTruthy());
    expect(off(view, 'challenge-send')).toBe(true);
    http['/community/cohorts'] = { cohorts: SPACES };
    await press(view, 'challenge-space');
    await waitFor(() => expect(view.getByText('Everyone')).toBeTruthy());
  });

  it('no board in a public space: no row, and none is sent though it was on before', async () => {
    const view = await open();
    await press(view, 'challenge-board');
    await press(view, 'challenge-space');
    await press(view, `challenge-pick-${OPEN}`);
    expect(view.queryByTestId('challenge-board')).toBeNull();
    await press(view, 'challenge-send');
    expect(sent()).toEqual({ ...TWELVE, cohort_id: OPEN });
  });
});

describe('Start', () => {
  it('two fast taps send once; then the page of the challenge stands in place of the form, and Back is Home', async () => {
    const view = await open();
    await act(async () => { const b = view.getByTestId('challenge-send'); fireEvent.press(b); fireEvent.press(b); });
    expect(mockPost).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CoachChallenge', params: { challengeId: CHALLENGE } })));
    expect(mockHaptics.success).toHaveBeenCalledTimes(1);
    await act(async () => { ref.goBack(); });
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome');
  });

  it('a started challenge whose answer cannot be read is no failure: the form closes', async () => {
    mockPost.mockResolvedValue({ data: 'OK' });
    const view = await open();
    await press(view, 'challenge-send');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
  });

  it('a failure keeps every entry and says why; Try again has the same key, other words a new one', async () => {
    http[STARTED] = { challenges: [], next_cursor: null }; // Try again looks first: the server does not have it
    mockPost.mockRejectedValueOnce(refused(503)).mockRejectedValueOnce(offline()).mockRejectedValueOnce(refused(503));
    const view = await open();
    await press(view, 'challenge-tile-steps');
    await press(view, 'challenge-send');
    await waitFor(() => expect(view.getByTestId('challenge-failed').props.children).toBe('The challenge did not start. Try again.'));
    expect(name(view)).toBe('200,000 steps in October');
    expect(mockHaptics.error).toHaveBeenCalledTimes(1);
    await press(view, 'challenge-send');
    await waitFor(() => expect(view.getByTestId('challenge-failed').props.children).toBe('You appear to be offline. Check your connection, then try again.'));
    await press(view, 'challenge-more');
    expect(view.queryByTestId('challenge-failed')).toBeNull();
    await press(view, 'challenge-send');
    const [first, second, third] = mockPost.mock.calls.map((c) => c[2].headers['Idempotency-Key']);
    expect(second).toBe(first);
    expect(third).not.toBe(first);
    expect(ref.getCurrentRoute()?.name).toBe('CoachChallengeEdit');
  });

  it.each([
    [400, 'community.challenge.invalid_window', 'Pick a last day after the first day.'],
    [403, 'community.challenge.not_coach', 'The challenge did not start. Try again.'],
    [404, 'community.challenge.not_found', 'This is no longer available. It may have been removed or hidden. Go back and refresh.'],
  ])('%i %s says "%s"', async (status, code, words) => {
    mockPost.mockRejectedValueOnce(refused(status, code));
    const view = await open();
    await press(view, 'challenge-send');
    await waitFor(() => expect(view.getByTestId('challenge-failed').props.children).toBe(words));
  });
});

describe('B7, Change challenge', () => {
  const change = (more: Record<string, unknown> = {}) => {
    http[`/community/challenges/${CHALLENGE}`] = { challenge: running(more), participation: null };
    return open({ challengeId: CHALLENGE });
  };

  it('reads the challenge first, with the header; no tiles and no space; Save sends only what moved', async () => {
    jest.setSystemTime(new Date(2026, 9, 17, 9));
    const view = await change();
    expect(mockGet).toHaveBeenCalledWith(`/community/challenges/${CHALLENGE}`, { headers: { 'x-client-challenge-view': '2' } });
    expect(view.getByText('Change challenge')).toBeTruthy();
    expect(view.getByText('Changes show for everyone at once.')).toBeTruthy();
    expect(view.queryByTestId('challenge-tile-sessions')).toBeNull();
    expect(view.queryByTestId('challenge-space')).toBeNull();
    expect(checked(view, 'challenge-length-month')).toBe(true);
    await press(view, 'challenge-board');
    await press(view, 'challenge-send');
    expect(changed()).toEqual({ leaderboard_enabled: true });
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
  });

  it('a new goal takes the name the page wrote and its ready sentence along', async () => {
    const view = await change();
    await press(view, 'challenge-more');
    await press(view, 'challenge-send');
    expect(changed()).toEqual({ title: '13 sessions in October', target_value: 13, description: '' });
  });

  it('back where it was, nothing is left to send: the button is as drawn, and a tap closes the page', async () => {
    const view = await change();
    await press(view, 'challenge-more');
    await press(view, 'challenge-less');
    expect(off(view, 'challenge-send')).toBe(false);
    await press(view, 'challenge-send');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    expect(mockPatch).not.toHaveBeenCalled();
  });

  it('back where it was after a save with no answer: the server may have the other goal, so it is sent again as it stands', async () => {
    const view = await change();
    mockPatch.mockRejectedValueOnce(offline());
    await press(view, 'challenge-more');
    await press(view, 'challenge-send');
    await press(view, 'challenge-less');
    await press(view, 'challenge-send');
    expect(mockPatch.mock.calls[1][1]).toEqual({ title: '12 sessions in October', target_value: 12, description: 'Twelve sessions, any kind. Who is in?' });
  });

  it('a name the coach typed stays with a new goal', async () => {
    const view = await change({ title: 'Move with me', description: null });
    await press(view, 'challenge-more');
    await press(view, 'challenge-send');
    expect(changed()).toEqual({ target_value: 13 });
  });

  it('once it has begun only the last day can be picked; the lengths count from its own first day, and one that is gone cannot be picked', async () => {
    jest.setSystemTime(new Date(2026, 9, 17, 9));
    const view = await change();
    expect(off(view, 'challenge-length-two')).toBe(true); // Oct 1 to Oct 14
    await press(view, 'challenge-length-two');
    expect(dates(view)).toBe('Oct 1 to Oct 31');
    await press(view, 'challenge-length-four');
    expect(dates(view)).toBe('Oct 1 to Oct 28');
    await press(view, 'challenge-dates');
    expect(view.queryByText('First day')).toBeNull();
    expect(view.getByText('Last day')).toBeTruthy();
    expect(view.getByTestId('challenge-picker').props.minDay).toEqual(new Date(2026, 9, 17));
    await pick(view, new Date(2026, 10, 8));
    await press(view, 'challenge-send');
    expect(changed()).toEqual({ title: '12 sessions', ends_at: at(2026, 11, 9) });
  });

  it.each(['Pacific/Honolulu', 'America/New_York', 'Pacific/Kiritimati'])('CHALLENGE-DAY-LOG-M: a coach of Los Angeles who is in %s reads the days as set; a save moves none, and one that has begun keeps its first day', async (phone) => {
    const zone = (tz?: string) => require('vm').runInThisContext(tz ? `process.env.TZ = '${tz}'` : 'delete process.env.TZ');
    const was = process.env.TZ;
    zone(phone);
    try {
      jest.setSystemTime(new Date('2026-10-01T07:30:00Z')); // half an hour after it began
      const view = await change({ starts_at: '2026-10-01T07:00:00.000Z', ends_at: '2026-11-01T07:00:00.000Z' });
      expect(dates(view)).toBe('Oct 1 to Oct 31');
      expect(checked(view, 'challenge-length-month')).toBe(true);
      await press(view, 'challenge-dates');
      expect(view.queryByText('First day')).toBeNull();
      await act(async () => { view.getByTestId('challenge-picker').props.onClose(); });
      await press(view, 'challenge-more');
      await press(view, 'challenge-send');
      expect(changed()).toEqual({ title: '13 sessions in October', target_value: 13, description: '' });
      await view.unmount();
    } finally { zone(was); }
  });
  it('one that has ended: one sentence, and nothing says to try again', async () => {
    const view = await change();
    mockPatch.mockRejectedValue(refused(409, 'community.challenge.ended'));
    await press(view, 'challenge-more');
    await press(view, 'challenge-send');
    expect(view.getByTestId('challenge-failed')).toHaveTextContent('This challenge has ended.');
  });

  it('not begun: both days can be picked; a month that would move the first day of one that runs cannot', async () => {
    const soon = await change({ title: '12 sessions in 2 weeks', starts_at: at(2026, 10, 10), ends_at: at(2026, 10, 24) });
    expect(checked(soon, 'challenge-length-two')).toBe(true);
    expect(dates(soon)).toBe('Oct 10 to Oct 23');
    await press(soon, 'challenge-dates');
    expect(soon.getByText('First day')).toBeTruthy();
    await soon.unmount();
    jest.setSystemTime(new Date(2026, 9, 25));
    const late = await change({ title: '12 sessions in 2 weeks', starts_at: at(2026, 10, 20), ends_at: at(2026, 11, 3) });
    expect(late.getByTestId('challenge-length-month').props.accessibilityLabel).toBe('November');
    expect(off(late, 'challenge-length-month')).toBe(true);
    expect(off(late, 'challenge-length-four')).toBe(false);
  });

  it('days that fit no length: none is on', async () => {
    const view = await change({ title: '12 sessions', ends_at: at(2026, 10, 10) });
    for (const l of ['two', 'four', 'month']) expect(checked(view, `challenge-length-${l}`)).toBe(false);
  });

  it('14 days picked by hand: the name says no length, so none is on, and it still follows the goal', async () => {
    const view = await change({ title: '12 sessions', description: null, ends_at: at(2026, 10, 15) });
    for (const l of ['two', 'four', 'month']) expect(checked(view, `challenge-length-${l}`)).toBe(false);
    await press(view, 'challenge-more');
    await press(view, 'challenge-send');
    expect(changed()).toEqual({ title: '13 sessions', target_value: 13 });
  });

  it('nobody joined: the unit opens its sheet and a new one is sent', async () => {
    const view = await change({ description: null });
    await press(view, 'challenge-unit');
    await press(view, 'challenge-pick-early nights');
    await press(view, 'challenge-send');
    expect(changed()).toEqual({ title: '12 early nights in October', unit: 'early nights' });
  });

  it('one person joined: the unit is no button any more, and the page says why', async () => {
    const view = await change({ joined_count: 1 });
    expect(view.queryByTestId('challenge-unit')).toBeNull();
    expect(view.getByText('sessions')).toBeTruthy();
    expect(view.getByText('Somebody has joined, so the unit stays.')).toBeTruthy();
  });

  it('a server that does not count yet (127222cc): the unit is no button, and the page claims nothing about who joined', async () => {
    const view = await change({ joined_count: undefined, created_by: undefined, space: undefined });
    expect(view.queryByTestId('challenge-unit')).toBeNull();
    expect(view.queryByText('Somebody has joined, so the unit stays.')).toBeNull();
    await press(view, 'challenge-board');
    await press(view, 'challenge-send');
    expect(changed()).toEqual({ leaderboard_enabled: true });
  });

  it('somebody joined while the page stood open (409): it says so once, the unit is what it was, and the rest can be saved', async () => {
    const view = await change({ description: null });
    await press(view, 'challenge-unit');
    await press(view, 'challenge-pick-steps');
    await press(view, 'challenge-board');
    mockPatch.mockRejectedValueOnce(refused(409, 'community.challenge.unit_fixed'));
    http[`/community/challenges/${CHALLENGE}`] = { challenge: running({ description: null, joined_count: 1 }), participation: null };
    await press(view, 'challenge-send');
    await waitFor(() => expect(view.queryByTestId('challenge-unit')).toBeNull());
    expect(view.getAllByText('Somebody has joined, so the unit stays.')).toHaveLength(1);
    expect(name(view)).toBe('12 sessions in October');
    await press(view, 'challenge-send');
    expect(mockPatch.mock.calls[1][1]).toEqual({ leaderboard_enabled: true });
  });

  it('a save that fails keeps the page and every entry, also when the read after it fails', async () => {
    const view = await change();
    await press(view, 'challenge-more');
    mockPatch.mockRejectedValueOnce(refused(500));
    http[`/community/challenges/${CHALLENGE}`] = refused(503);
    await act(async () => { const b = view.getByTestId('challenge-send'); fireEvent.press(b); fireEvent.press(b); });
    expect(mockPatch).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(view.getByTestId('challenge-failed').props.children).toBe('Your changes did not save. Try again.'));
    expect(name(view)).toBe('13 sessions in October');
  });

  it('no board row for a challenge of a public space', async () => {
    const view = await change({ cohort_id: OPEN });
    await waitFor(() => expect(view.queryByTestId('challenge-board')).toBeNull());
    expect(view.getByTestId('challenge-words')).toBeTruthy();
  });

  it('no board row either while the spaces are not known: the server refuses a board in a public one', async () => {
    http['/community/cohorts'] = refused(503);
    const view = await change();
    expect(view.queryByTestId('challenge-board')).toBeNull();
    expect(view.getByTestId('challenge-words')).toBeTruthy();
  });

  it('a first read that fails says so; Try again reads it', async () => {
    http[`/community/challenges/${CHALLENGE}`] = refused(503);
    const view = await open({ challengeId: CHALLENGE });
    expect(view.getByText('Challenge not loaded')).toBeTruthy();
    http[`/community/challenges/${CHALLENGE}`] = { challenge: running(), participation: null };
    await press(view, 'challenge-retry');
    await waitFor(() => expect(name(view)).toBe('12 sessions in October'));
  });

  it('Close leaves with nothing sent', async () => {
    const view = await change();
    await press(view, 'challenge-more');
    await press(view, 'challenge-close');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    expect(mockPatch).not.toHaveBeenCalled();
  });
});
