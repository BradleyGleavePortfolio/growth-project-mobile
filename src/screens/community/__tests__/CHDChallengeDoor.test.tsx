/**
 * CHALLENGE-DOOR ("coach starts challenge - style B", #ALM-E205; pages challenge_B1_menu, B5_tab, B6_one and B8_end): the
 * way a coach goes with a challenge, through the real coach Community stack, the real Home, form and pages, the real hooks
 * and wire files: the row behind the community's name, the start, its own page, the third tab, its end. The HTTP edge is a
 * small made-up server that keeps the challenges; the phone's parts are stand-ins as in CCSChallengeForm. Names and ids are
 * made up. Today is Thursday, October 15, 2026.
 */
import React from 'react';
import { Platform } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render } from '@testing-library/react-native';
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a), patch: async () => ({ data: {} }), put: async () => ({ data: {} }), delete: async () => ({ data: {} }) },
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
jest.mock('../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: {} }) }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), lightImpact: jest.fn() } }));
jest.mock('../../../ui/pickers/PhonePicker', () => ({ PhonePicker: () => null }));
jest.mock('../../../components/community/CommunityTermsGate', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('../CoachActivityTab', () => ({ __esModule: true, default: () => null, useActivityCount: () => ({ count: 4, refetch: jest.fn() }) }));
{
  const fs = jest.requireActual('fs');
  const path = jest.requireActual('path');
  const source: string = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'navigation', 'CoachCommunityNavigator.tsx'), 'utf8');
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '\.\.\/(screens\/[^']+)'/gm)) {
    const modulePath = match[1] as string;
    const label = modulePath.split('/').pop() as string;
    if (['CoachChallengeEditScreen', 'CoachChallengeScreen', 'CoachSpacesHomeScreen'].includes(label)) continue;
    const named = label === 'CoachCommunityInboxScreen' ? () => ({ membersLabel: jest.requireActual('../CoachCommunityInboxScreen').membersLabel }) : () => ({});
    jest.doMock(`../../../${modulePath}`, () => ({ __esModule: true, ...named(), default: function Screen() { return require('react').createElement(require('react-native').Text, null, label); } }));
  }
}

jest.useFakeTimers({
  now: new Date(2026, 9, 15, 9, 41), advanceTimers: true, doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame',
    'requestIdleCallback', 'cancelIdleCallback', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'],
});

/* eslint-disable @typescript-eslint/no-var-requires */
const CoachCommunityNavigator = require('../../../navigation/CoachCommunityNavigator').default;
const HomeActivitySwitch = require('../../../components/community/HomeActivitySwitch').default;
const { useBlockedUsersStore } = require('../../../store/blockedUsersStore');
/* eslint-enable @typescript-eslint/no-var-requires */

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1), EVERYONE = uuid(12), RUNNING = uuid(50), SMALL = uuid(51), OVER = uuid(52);
const at = (m: number, d: number) => new Date(2026, m - 1, d).toISOString();
type Row = Record<string, unknown> & { id: string; status: string };
const challenge = (id: string, more: Record<string, unknown> = {}): Row => ({
  id, workspace_id: WS, cohort_id: EVERYONE, created_by_user_id: uuid(2), title: '12 sessions in October', description: null, status: 'active', starts_at: at(10, 1), ends_at: at(11, 1), metric_key: null,
  target_value: 12, unit: 'sessions', leaderboard_enabled: false, created_at: at(10, 1), updated_at: at(10, 1), archived: false, my_participation: null,
  joined_count: 18, can_join_count: 24, finished_count: 3, created_by: { first_name: 'Sam', is_coach: true }, space: { id: EVERYONE, name: 'Everyone' }, ...more,
});
const person = (n: number, name: string, progress: number) => ({ user_id: uuid(n), name, progress_value: progress, rank: n, is_self: false });
const refused = (status: number, code?: string) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, config: {}, response: { status, data: code ? { code } : {} } });
const offline = () => Object.assign(new Error('Network Error'), { isAxiosError: true, config: {} });

/** The made-up server: what it keeps, and what it refuses next. */
const server = { spaces: [] as Record<string, unknown>[], rows: [] as Row[], board: [] as ReturnType<typeof person>[], fails: {} as Record<string, unknown> };
const LIST = `/community/workspaces/${WS}/challenges`;
const asked = (url: string) => mockGet.mock.calls.filter(([u]) => u === url).length;
const sent = (url: string) => mockPost.mock.calls.filter(([u]) => u === url).length;

beforeEach(() => {
  Platform.OS = 'android'; // a sheet is gone at once; that an iPhone waits for it is useNextWindow's own test
  for (const [k, v] of Object.entries(mockFlags)) if (typeof v === 'boolean') mockFlags[k] = true;
  useBlockedUsersStore.setState({ blocked: [] });
  server.spaces = [{ id: EVERYONE, workspace_id: WS, name: 'Everyone', is_default_space: true, kind: 'chat', posting_policy: 'all', visibility: 'clients', member_count: 24, unread_count: 0, parent_id: null, sort_order: 0, notify_mode: 'mentions' }];
  server.rows = [];
  server.board = [];
  server.fails = {};
  mockGet.mockReset().mockImplementation(async (url: string, config?: { params?: { status?: string; cursor?: string } }) => {
    const wrong = server.fails[`GET ${url}`];
    if (wrong) throw wrong;
    if (url === '/community/me') return { data: { workspace_id: WS, feature_flag_state: 'enabled', dm_policy: 'coach_initiated' } };
    if (url === '/community/cohorts') return { data: { cohorts: server.spaces } };
    if (url === LIST) return { data: { challenges: server.rows.filter((r) => r.status === config?.params?.status), next_cursor: null } };
    const [, id, more] = /^\/community\/challenges\/([^/]+)(\/leaderboard)?$/.exec(url) ?? [];
    if (!id) throw refused(404);
    const one = server.rows.find((r) => r.id === id);
    if (!one) throw refused(404);
    if (!more) return { data: { challenge: one } };
    const from = config?.params?.cursor ? server.board.findIndex((p) => p.user_id === config.params?.cursor) + 1 : 0;
    const rows = server.board.slice(from, from + 50);
    return { data: { available: one.leaderboard_enabled, opted_in: false, rows, next_cursor: from + 50 < server.board.length ? rows[49].user_id : null, sharing_count: server.board.length } };
  });
  mockPost.mockReset().mockImplementation(async (url: string, body: Record<string, unknown>) => {
    const wrong = server.fails[`POST ${url}`];
    delete server.fails[`POST ${url}`];
    if (wrong === 'kept, no answer') { server.rows.unshift(challenge(uuid(60), { ...body, joined_count: 0, finished_count: 0 })); throw offline(); }
    if (wrong) throw wrong;
    if (url === LIST) { server.rows.unshift(challenge(uuid(60), { ...body, joined_count: 0, finished_count: 0 })); return { data: { challenge: server.rows[0] } }; }
    const [, id, what] = /^\/community\/challenges\/([^/]+)\/(end|archive)$/.exec(url) ?? [];
    const one = server.rows.find((r) => r.id === id);
    if (one && what === 'end') Object.assign(one, { status: 'completed', ends_at: new Date().toISOString() });
    if (what === 'archive') server.rows = server.rows.filter((r) => r.id !== id);
    return { data: { challenge: one } };
  });
});

afterAll(() => { Platform.OS = 'ios'; });

const ref = createNavigationContainerRef<ParamListBase>();
const Root = createNativeStackNavigator();
type View = Awaited<ReturnType<typeof render>>;
let qc: QueryClient;
/** Every read is answered and drawn; two still turns in a row are the end (as CCSChallengeForm counts them). */
async function settled() {
  for (let turn = 1, still = 0; still < 3; turn += 1) {
    if (turn > 1000) throw new Error('A read is never answered.');
    await act(() => new Promise<void>((told) => { notifyManager.schedule(() => told()); }));
    still = qc.isFetching() || qc.isMutating() ? 0 : still + 1;
  }
}
async function open(screen = 'CoachCommunityHome', params?: object): Promise<View> {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  const view = await render(
    <QueryClientProvider client={qc}>
      <NavigationContainer ref={ref}><Root.Navigator screenOptions={{ headerShown: false }}><Root.Screen name="CommunityStack" component={CoachCommunityNavigator} /></Root.Navigator></NavigationContainer>
    </QueryClientProvider>,
  );
  if (screen !== 'CoachCommunityHome') await act(async () => { ref.navigate('CommunityStack', { screen, params }); });
  await settled();
  return view;
}
const press = async (view: View, id: string) => { await act(async () => { fireEvent.press(view.getByTestId(id, { includeHiddenElements: true })); }); await settled(); };
const back = async () => { await act(async () => { ref.goBack(); }); await settled(); };
const where = () => ref.getCurrentRoute()?.name;
const label = (view: View, id: string) => view.getByTestId(id).props.accessibilityLabel;
const tabs = (view: View) => view.getAllByRole('tab').map((t) => t.props.accessibilityLabel);
const menu = async (view: View) => {
  await press(view, 'coach-home-name');
  return view.getAllByTestId(/^coach-home-menu-(?!scrim$|window$)[a-z]+$/).map((r) => r.props.testID.replace('coach-home-menu-', ''));
};

describe('the door', () => {
  it('stands behind the name, after Events, and opens the start page', async () => {
    const view = await open();
    const rows = await menu(view);
    expect(rows.slice(rows.indexOf('events'))).toEqual(['events', 'challenge', 'reports', 'layout']);
    expect(view.getByText('Start a challenge')).toBeTruthy();
    await press(view, 'coach-home-menu-challenge');
    expect(where()).toBe('CoachChallengeEdit');
  });

  it.each<[string, () => void]>([
    ['without a space', () => { server.spaces = []; }],
    ['with no space but a section', () => { server.spaces = server.spaces.map((c) => ({ ...c, kind: 'section' })); }],
    ['on a server from before the counts and the end (its spaces say no notify_mode)', () => { server.spaces = server.spaces.map(({ notify_mode: _, ...c }) => c); }],
    ['while the spaces do not load', () => { server.fails['GET /community/cohorts'] = refused(500); }],
    ["with the app's switch off", () => { mockFlags.communityChallenges = false; }],
  ])('%s: no row, no third tab, and nothing is asked', async (_, so) => {
    server.rows = [challenge(RUNNING)];
    so();
    const view = await open();
    expect(await menu(view)).not.toContain('challenge');
    expect(tabs(view)).not.toContain('Challenges');
    expect(asked(LIST)).toBe(0);
  });
});

it("the server's own switch is off: no read says so, but the first refused start does, and then the door is shut", async () => {
  server.fails[`POST ${LIST}`] = Object.assign(refused(503), { response: { status: 503, data: { disabled: true, retry_after: null, error: 'community.disabled' } } });
  const view = await open();
  await menu(view);
  await press(view, 'coach-home-menu-challenge');
  await press(view, 'challenge-send');
  expect(view.getByTestId('challenge-failed')).toBeTruthy();
  await back();
  expect(await menu(view)).not.toContain('challenge');
});

describe('the whole way', () => {
  it('a coach starts one, sees it on its own page and in the third tab, and ends it', async () => {
    const view = await open();
    expect(tabs(view)).toEqual(['Home', 'Activity, 4 new']);
    await menu(view);
    await press(view, 'coach-home-menu-challenge');
    await press(view, 'challenge-send');
    // Its own page: not the chat, where nothing stands of it.
    expect(where()).toBe('CoachChallenge');
    expect(sent(LIST)).toBe(1);
    expect(label(view, 'coach-challenge-card')).toBe('12 sessions in October, 0 of 24 joined, 16 days left');
    await back();
    expect(where()).toBe('CoachCommunityHome');
    expect(tabs(view)).toEqual(['Home', 'Activity, 4 new', 'Challenges']);
    expect(label(view, `coach-challenge-${uuid(60)}`)).toBe('12 sessions in October, Everyone, 16 days left, 0 of 24 joined');
    await press(view, `coach-challenge-${uuid(60)}`);
    await press(view, 'coach-challenge-end');
    expect(view.getByText('End this challenge?')).toBeTruthy();
    expect(view.getByText('12 sessions in October closes today. Everyone keeps their result.')).toBeTruthy();
    await press(view, 'coach-challenge-end-yes');
    expect(sent(`/community/challenges/${uuid(60)}/end`)).toBe(1);
    expect(where()).toBe('CoachChallenge');
    expect(label(view, 'coach-challenge-card')).toBe('12 sessions in October, 0 of 24 joined, Ended Oct 15');
    expect(view.queryByTestId('coach-challenge-change')).toBeNull();
    expect(view.queryByTestId('coach-challenge-end')).toBeNull();
    await back();
    expect(label(view, `coach-challenge-${uuid(60)}`)).toBe('12 sessions in October, Finished, Oct 15');
    expect(view.getByTestId('coach-challenges-start')).toBeTruthy();
  });

  it('one that was started by mistake is asked for twice, then gone, and the coach is home again', async () => {
    server.rows = [challenge(RUNNING)];
    const view = await open();
    await press(view, 'coach-home-tab-challenges');
    await press(view, `coach-challenge-${RUNNING}`);
    await press(view, 'coach-challenge-end');
    await press(view, 'coach-challenge-remove');
    expect(view.getByText('Remove this challenge?')).toBeTruthy();
    expect(view.getByText('It disappears for everyone.')).toBeTruthy();
    expect(sent(`/community/challenges/${RUNNING}/archive`)).toBe(0);
    await press(view, 'coach-challenge-end-yes');
    expect(sent(`/community/challenges/${RUNNING}/archive`)).toBe(1);
    expect(where()).toBe('CoachCommunityHome');
    expect(tabs(view)).toEqual(['Home', 'Activity, 4 new']);
  });

  it('an end that fails says so in the sheet, and the next tap sends it again', async () => {
    server.rows = [challenge(RUNNING)];
    server.fails[`POST /community/challenges/${RUNNING}/end`] = refused(500);
    const view = await open('CoachChallenge', { challengeId: RUNNING });
    await press(view, 'coach-challenge-end');
    await press(view, 'coach-challenge-end-yes');
    expect(view.getByTestId('coach-challenge-end-failed').props.children).toBe('The challenge did not end. Try again.');
    await press(view, 'coach-challenge-end-yes');
    expect(label(view, 'coach-challenge-card')).toContain('Ended Oct 15');
  });

  it('a name of 160 letters in the largest text: the sheet stays on the phone and its words scroll', async () => {
    server.rows = [challenge(RUNNING, { title: 'Move with me '.repeat(12) })];
    const view = await open('CoachChallenge', { challengeId: RUNNING });
    await press(view, 'coach-challenge-end');
    expect(require('react-native').StyleSheet.flatten(view.getByTestId('coach-challenge-end-sheet').props.style).maxHeight).toBe('90%');
    expect(view.getByTestId('coach-challenge-end-scroll')).toBeTruthy();
  });

  it('one that has not begun can be changed and removed, not ended', async () => {
    server.rows = [challenge(RUNNING, { starts_at: at(11, 1), ends_at: at(12, 1), title: '12 sessions in November', joined_count: 0, finished_count: 0 })];
    const view = await open('CoachChallenge', { challengeId: RUNNING });
    expect(label(view, 'coach-challenge-card')).toContain('Starts Nov 1');
    expect(label(view, 'coach-challenge-end')).toBe('Remove');
    await press(view, 'coach-challenge-end');
    expect(view.getByText('Remove this challenge?')).toBeTruthy();
    expect(view.queryByTestId('coach-challenge-remove')).toBeNull();
  });

  it('one that is gone says so, with a way back', async () => {
    const view = await open('CoachChallenge', { challengeId: RUNNING });
    expect(view.getByTestId('coach-challenge-error')).toBeTruthy();
    expect(view.queryByTestId('coach-challenge-card')).toBeNull();
  });
});

describe('Try again after a start without an answer', () => {
  const tried = async () => {
    const view = await open('CoachChallengeEdit');
    await press(view, 'challenge-send');
    expect(where()).toBe('CoachChallengeEdit');
    expect(view.getByTestId('challenge-failed')).toBeTruthy();
    return view;
  };

  it('the server has it: the phone finds it, sends nothing more and opens it', async () => {
    server.fails[`POST ${LIST}`] = 'kept, no answer';
    const view = await tried();
    await press(view, 'challenge-send');
    expect(sent(LIST)).toBe(1);
    expect(server.rows).toHaveLength(1);
    expect(where()).toBe('CoachChallenge');
  });

  it('the server does not have it: it is sent once more', async () => {
    server.fails[`POST ${LIST}`] = offline();
    const view = await tried();
    await press(view, 'challenge-send');
    expect(sent(LIST)).toBe(2);
    expect(server.rows).toHaveLength(1);
  });

  it('the phone cannot look: nothing is sent', async () => {
    server.fails[`POST ${LIST}`] = 'kept, no answer';
    const view = await tried();
    server.fails[`GET ${LIST}`] = offline();
    await press(view, 'challenge-send');
    expect(sent(LIST)).toBe(1);
    expect(where()).toBe('CoachChallengeEdit');
  });
});

describe('the third tab', () => {
  it('the newest large, the next small, the finished ones in rows with their last day, the last to end first', async () => {
    server.rows = [
      challenge(RUNNING),
      challenge(SMALL, { title: '300 active minutes', ends_at: at(10, 21), target_value: 300, unit: 'minutes', joined_count: 9, can_join_count: 18, finished_count: 2 }),
      challenge(OVER, { title: 'Plank minutes', status: 'completed', ends_at: at(9, 1) }),
      challenge(uuid(53), { title: '200,000 steps', status: 'completed', ends_at: at(10, 1) }),
    ];
    const view = await open();
    await press(view, 'coach-home-tab-challenges');
    expect(label(view, `coach-challenge-${RUNNING}`)).toBe('12 sessions in October, Everyone, 16 days left, 18 of 24 joined, 3 reached the goal');
    expect(label(view, `coach-challenge-${SMALL}`)).toBe('300 active minutes, Everyone, 5 days left, 9 of 18 joined');
    expect(view.getAllByRole('button', { name: /, Finished, / }).map((r) => r.props.accessibilityLabel)).toEqual(['200,000 steps, Finished, Sep 30', 'Plank minutes, Finished, Aug 31']);
    await press(view, 'coach-challenges-start');
    expect(where()).toBe('CoachChallengeEdit');
  });

  it('what the server did not count is not said, and nobody is "0 reached the goal"', async () => {
    server.rows = [challenge(RUNNING, { joined_count: undefined, can_join_count: undefined, finished_count: 0 })];
    const view = await open();
    await press(view, 'coach-home-tab-challenges');
    expect(label(view, `coach-challenge-${RUNNING}`)).toBe('12 sessions in October, Everyone, 16 days left');
  });

  it.each(['android', 'ios'] as const)('%s: the first challenge a coach starts brings the third tab at once, and it stays when only a finished one is left', async (os) => {
    Platform.OS = os;
    const view = await open();
    /** A tap in a sheet that leads on. An iPhone says that the window is gone, and only then goes on. */
    const onward = async (id: string, window: string) => {
      const gone = view.getByTestId(window).props.onDismiss;
      await press(view, id);
      if (os === 'ios') await act(async () => { gone(); });
      await settled();
    };
    expect(tabs(view)).toEqual(['Home', 'Activity, 4 new']);
    await menu(view);
    await onward('coach-home-menu-challenge', 'coach-home-menu-window');
    await press(view, 'challenge-send');
    await back();
    expect(tabs(view)).toEqual(['Home', 'Activity, 4 new', 'Challenges']);
    expect(view.getByTestId('coach-home-tab-challenges').props.accessibilityState.selected).toBe(true);
    await press(view, `coach-challenge-${uuid(60)}`);
    await press(view, 'coach-challenge-end');
    await onward('coach-challenge-end-yes', 'coach-challenge-end-window');
    await back();
    expect(server.rows.map((r) => r.status)).toEqual(['completed']);
    expect(tabs(view)).toEqual(['Home', 'Activity, 4 new', 'Challenges']);
    expect(label(view, `coach-challenge-${uuid(60)}`)).toBe('12 sessions in October, Finished, Oct 15');
  });

  it('at 360 wide with text of 130% the three tabs fill the track, and Challenges has the room its word takes', async () => {
    const size = jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({ width: 360, height: 740, scale: 3, fontScale: 1.3 });
    const view = await render(<HomeActivitySwitch value="challenges" onChange={() => undefined} count={12} idPrefix="t" challenges />);
    await act(async () => { fireEvent(view.getByTestId('t-switch'), 'layout', { nativeEvent: { layout: { width: 320, height: 48, x: 0, y: 0 } } }); });
    const tabStyles: { width: number; flex?: number }[] = view.getAllByRole('tab').map((t) => require('react-native').StyleSheet.flatten(t.props.style));
    const widths = tabStyles.map((t) => t.width);
    expect(tabStyles.map((t) => t.flex)).toEqual([undefined, undefined, undefined]); // a flex of 0 beside it leaves no width in a browser
    expect(widths.reduce((a, b) => a + b, 0)).toBeCloseTo(312, 3);
    expect(widths[2]).toBeGreaterThan(widths[0]);
    size.mockRestore();
  });
});

describe('the board on the page', () => {
  const PEOPLE = [person(1, 'Maya Patel', 12), person(2, 'Jordan Lee', 9), person(3, 'Riley Brooks', 8), person(4, 'Ana Diaz', 5), person(5, 'Ben Cole', 1)];
  const names = (view: View) => view.getAllByLabelText(/, \d+ of 12$/).map((r) => r.props.accessibilityLabel);

  it('the first three, then all of them, without the people the coach blocks', async () => {
    server.rows = [challenge(RUNNING, { leaderboard_enabled: true })];
    server.board = PEOPLE;
    useBlockedUsersStore.setState({ blocked: [{ id: uuid(4), name: 'Ana Diaz' }] });
    const view = await open('CoachChallenge', { challengeId: RUNNING });
    expect(names(view)).toEqual(['Maya Patel, 12 of 12', 'Jordan Lee, 9 of 12', 'Riley Brooks, 8 of 12']);
    await press(view, 'coach-challenge-board-all');
    expect(names(view)).toEqual(['Maya Patel, 12 of 12', 'Jordan Lee, 9 of 12', 'Riley Brooks, 8 of 12', 'Ben Cole, 1 of 12']);
  });

  it('"Show all" reads on until the last page is there', async () => {
    server.rows = [challenge(RUNNING, { leaderboard_enabled: true })];
    server.board = Array.from({ length: 60 }, (_, i) => person(i + 1, `Person ${i + 1}`, 12));
    const view = await open('CoachChallenge', { challengeId: RUNNING });
    expect(label(view, 'coach-challenge-board-all')).toBe('Show all 60');
    await press(view, 'coach-challenge-board-all');
    expect(names(view)).toHaveLength(60);
  });

  it('REAL-MENDS: opened again right after somebody logged, the board says the new number, as the card above it', async () => {
    server.rows = [challenge(RUNNING, { leaderboard_enabled: true })];
    server.board = [person(1, 'Maya Patel', 9)];
    const view = await open();
    qc.setDefaultOptions({ queries: { retry: false, gcTime: Infinity, staleTime: 30_000 } }); // the app's own (queryClient.ts)
    const look = async () => { await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachChallenge', params: { challengeId: RUNNING } }); }); await settled(); };
    await look();
    expect(names(view)).toEqual(['Maya Patel, 9 of 12']);
    await back();
    server.board = [person(1, 'Maya Patel', 12)];
    await look();
    expect(names(view)).toEqual(['Maya Patel, 12 of 12']);
  });

  it('nobody shares yet: one quiet line; with the board off there is no card and nothing is asked', async () => {
    server.rows = [challenge(RUNNING, { leaderboard_enabled: true }), challenge(SMALL)];
    const view = await open('CoachChallenge', { challengeId: RUNNING });
    expect(view.getByText('Nobody shares their progress yet.')).toBeTruthy();
    await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachChallenge', params: { challengeId: SMALL } }); });
    await settled();
    expect(asked(`/community/challenges/${SMALL}/leaderboard`)).toBe(0);
  });

  it('Change opens the form of this challenge, Open the chat its space', async () => {
    server.rows = [challenge(RUNNING)];
    const view = await open('CoachChallenge', { challengeId: RUNNING });
    await press(view, 'coach-challenge-change');
    expect(ref.getCurrentRoute()).toMatchObject({ name: 'CoachChallengeEdit', params: { challengeId: RUNNING } });
    await back();
    await press(view, 'coach-challenge-chat');
    expect(ref.getCurrentRoute()).toMatchObject({ name: 'CommunitySpaceChat', params: { cohortId: EVERYONE } });
  });
});
