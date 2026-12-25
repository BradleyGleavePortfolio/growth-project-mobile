/**
 * COACH-FIRST-DAY-M: what a coach, and a client of that coach, reads on the first day is true and leads somewhere. One
 * drawn page for each point, with the real screens, hooks, stores, navigation container and services/api: only the
 * transport under services/api is a stand-in (`server`: a route it does not hold is a 404; `signal` false: no
 * connection). The switches are the ones of the store build, and the phone is 390 by 844 at normal text.
 */
import React from 'react';
import { StyleSheet, Text, type RefreshControl } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios';
import type { CurrentUser } from '../hooks/useCurrentUser';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({
  Ionicons: () => null, MaterialIcons: () => null, MaterialCommunityIcons: () => null, Feather: () => null,
}));
const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  const on = ['coachTabsV2', 'coachHomeV11', 'coachCommunity', 'communityDm', 'communityHomeV2', 'communitySpaceChat', 'communityChallenges', 'mealPlansV2'];
  return { ...actual, featureFlags: { ...actual.featureFlags, ...Object.fromEntries(on.map((k) => [k, true])) } };
});

import api from '../services/api';
import { setUserCache } from '../lib/userCache';
import { useCoachStore } from '../store/coachStore';
import CoachSetupChecklist from '../components/coach/setup/CoachSetupChecklist';
import CoachAppointmentTypesScreen from '../screens/coach/CoachAppointmentTypesScreen';
import CoachAvailabilityEditorScreen from '../screens/coach/CoachAvailabilityEditorScreen';
import CoachBookingInboxScreen from '../screens/coach/CoachBookingInboxScreen';
import CoachHoursScreen from '../screens/coach/CoachHoursScreen';
import CoachMealTemplatesScreen from '../screens/coach/CoachMealTemplatesScreen';
import OverviewScreen from '../screens/coach/command-center/OverviewScreen';
import CoachHomeV11 from '../screens/coach/home-v11/CoachHomeV11';
import ClientPeekSheet from '../screens/coach/lookup/ClientPeekSheet';
import MealPlansHome from '../screens/coach/meals/MealPlansHome';
import MoneyScreen from '../screens/coach/money/MoneyScreen';
import CoachSpacesHomeScreen from '../screens/community/CoachSpacesHomeScreen';
import CommunityHomeScreen from '../screens/community/CommunityHomeScreen';
import TrustCenterScreen from '../screens/TrustCenterScreen';
import HealthFitnessEmptyState from '../screens/client/wearables/empty/HealthFitnessEmptyState';
import type { RosterClient } from '../utils/coach/clientRoster';

configure({ asyncUtilTimeout: 5000 });

const id = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const COACH = { id: id(1), email: 'sam@example.com', name: 'Sam Rivera', role: 'coach' } as CurrentUser;
const CLIENT = { id: id(2), email: 'jo@example.com', name: 'Jo Park', role: 'student', coach_id: id(1) } as CurrentUser;
const WS = id(3);
const ROUTE = {
  overview: 'GET /coach/command-center/overview', connect: 'GET /coach/connect/status', packages: 'GET /v1/coach/packages', clients: 'GET /coach/clients',
  charges: 'GET /v1/coach/money/charges', week: 'GET /scheduling/coach/calendar', sessions: 'GET /scheduling/sessions',
  hours: `GET /scheduling/coaches/${id(1)}/availability`, types: `GET /scheduling/coaches/${id(1)}/session-types`, slots: `GET /scheduling/coaches/${id(1)}/open-slots`,
  setHours: `POST /scheduling/coaches/${id(1)}/availability`, addType: 'POST /scheduling/session-types', plans: 'GET /coach/daily-meal-plans', meals: 'GET /coach/meal-templates', recipes: 'GET /recipes',
  me: 'GET /community/me', spaces: 'GET /community/cohorts', workspace: `GET /community/workspaces/${WS}`, dms: `GET /community/workspaces/${WS}/dms`,
  challenges: `GET /community/workspaces/${WS}/challenges`, flags: 'GET /me/feature-flags',
};

let server: Record<string, unknown> = {};
let signal = true;
let sent: string[] = [];
const adapter: AxiosAdapter = async (config) => {
  if (!signal) throw new AxiosError('Network Error', 'ERR_NETWORK', config);
  const route = `${(config.method ?? 'get').toUpperCase()} ${(config.url ?? '').split('?')[0]}`;
  sent.push(route);
  const held = await (route in server ? server[route] : 404);
  const status = typeof held === 'number' ? held : 200;
  const response = { data: status === 200 ? held : {}, status, statusText: '', headers: {}, config } as AxiosResponse;
  if (status === 200) return response;
  throw new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_REQUEST', config, {}, response);
};

const Stack = createNativeStackNavigator<ParamListBase>();
const ref = createNavigationContainerRef<ParamListBase>();
const DOORS = ['CoachCommunityDmList', 'CommunityDmList'];
let qc: QueryClient;
type PageProps = { navigation: never; route: never };
async function draw(page: (p: PageProps) => React.ReactElement, params?: object) {
  await render(
    <QueryClientProvider client={qc}>
      <NavigationContainer ref={ref}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Page" initialParams={params}>{(p) => page(p as unknown as PageProps)}</Stack.Screen>
          <Stack.Screen name="CoachAvailabilityEditor" component={CoachAvailabilityEditorScreen as never} />
          <Stack.Screen name="CoachAppointmentTypes" component={CoachAppointmentTypesScreen as never} />
          <Stack.Screen name="CoachHours" component={CoachHoursScreen} />
          {DOORS.map((name) => <Stack.Screen key={name} name={name}>{() => <Text>{`door ${name}`}</Text>}</Stack.Screen>)}
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
}
/** Until every read of the page has its answer and the page has drawn it. */
async function quiet() {
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  await waitFor(() => expect(qc.isFetching()).toBe(0));
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
}
/** Every word the page draws or speaks, in one text. */
function words(): string {
  const out: string[] = [];
  const walk = (node: unknown): void => {
    if (typeof node === 'string') { out.push(node); return; }
    if (Array.isArray(node)) { node.forEach(walk); return; }
    const el = node as { props?: Record<string, unknown>; children?: unknown[] | null } | null;
    for (const key of ['accessibilityLabel', 'accessibilityHint']) if (typeof el?.props?.[key] === 'string') out.push(el.props[key] as string);
    (el?.children ?? []).forEach(walk);
  };
  walk(screen.toJSON());
  return out.join('|').replace(/\s+/g, ' ');
}

const realAdapter = api.defaults.adapter;
beforeEach(async () => {
  await AsyncStorage.clear();
  await setUserCache(COACH);
  useCoachStore.getState().reset();
  api.defaults.adapter = adapter;
  signal = true;
  sent = [];
  server = {};
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
});
afterEach(async () => { await cleanup(); qc.clear(); });
afterAll(() => { api.defaults.adapter = realAdapter; });

const ME = {
  feature_flag_state: 'enabled', workspace_id: WS, membership: null, unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false },
};
const SPACES = { feature_flag_state: 'enabled', cohorts: [{ id: id(4), workspace_id: WS, name: 'Everyone', is_default: true, kind: 'chat', visibility: 'clients', member_count: 3, my_role: 'client', unread_count: 0 }] };

describe('point 1: the row Direct messages on the coach Community home', () => {
  const open = async () => { await draw(() => <CoachSpacesHomeScreen />); await screen.findByTestId('coach-dm-entry'); await quiet(); };
  it('says nothing when its list was read and is empty, and still opens the list', async () => {
    server = { [ROUTE.me]: ME, [ROUTE.spaces]: SPACES, [ROUTE.dms]: { threads: [] } };
    await open();
    expect(sent).toContain(ROUTE.dms);
    expect(screen.queryByText('No conversations yet')).toBeNull();
    expect(screen.queryByTestId('coach-dm-entry-count')).toBeNull();
    expect(screen.getByTestId('coach-dm-entry').props.accessibilityLabel).toBe('Direct messages');
    await fireEvent.press(screen.getByTestId('coach-dm-entry'));
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityDmList');
  });
});

describe('point 2: the number of sent check-ins on Home says what it counts', () => {
  const overview = { roster_size: 3, active_today: 1, check_in_rate_7day: 0.5, open_alerts: 0, win_streak_count: 0, unread_messages: 0, pending_actions: 0 };
  const home = { wins: { count: 0, items: [] }, rings: { check_ins: { reviewed: 0, submitted: 1 }, replies: { answered: 0, received: 0 }, reach_outs: { contacted: 0, goal: 0 } } };
  const go = () => undefined;
  const drawHome = () => draw(() => (
    <CoachHomeV11 onOpenNeedsYou={go} onOpenClients={go} onOpenStreaks={go} onOpenMoney={go} onOpenDrafts={go} onOpenNotifications={go} onOpenSettings={go} />
  ));
  it('the tile, drawn and spoken: "1 of 3 checked in today"', async () => {
    server = { [ROUTE.overview]: { ...overview, home }, [ROUTE.clients]: [] };
    await drawHome();
    await screen.findByTestId('home-tile-active');
    expect(screen.getByTestId('home-tile-active').props.accessibilityLabel).toBe('1 of 3 checked in today');
    expect(screen.getByText('of 3 checked in today')).toBeTruthy();
    expect(words()).not.toMatch(/active today/i);
  });
  it('the same number on the two other pages that draw it: the Home of an older server and the old Overview', async () => {
    server = { [ROUTE.overview]: overview, [ROUTE.clients]: [] };
    await drawHome();
    expect(within(await screen.findByTestId('home-hero-today')).getByText('CHECKED IN TODAY')).toBeTruthy();
    expect(words()).not.toMatch(/active today/i);
    await cleanup();
    await draw(() => <OverviewScreen {...({ onNavigateToAtRisk: go, onNavigateToWinStreaks: go, onNavigateToInbox: go, onNavigateToActionQueue: go, onSelectClient: go, onOpenThread: go, onOpenMoney: go, onOpenClients: go } as never as React.ComponentProps<typeof OverviewScreen>)} />);
    expect(await screen.findByText('1 checked in today')).toBeTruthy();
    expect(words()).not.toMatch(/active today/i);
  });
});

describe('point 3: without a signal nothing is said to be unfinished', () => {
  it('the setup card: no title that says so, no count and no bar, and the lines that say it could not be checked stay', async () => {
    signal = false;
    await draw(() => <CoachSetupChecklist look="home" onOpen={() => undefined} />);
    // It is the first thing on the card now, so the line that parted it from the title goes with the title.
    expect(StyleSheet.flatten((await screen.findByTestId('coach-setup-checklist-error')).props.style)).toMatchObject({ borderTopWidth: 0 });
    expect(screen.getAllByText('This could not be checked just now.')).toHaveLength(4);
    expect(words()).not.toMatch(/Finish setting up|of 4 done/);
    expect(screen.queryByTestId('coach-setup-checklist-bar')).toBeNull();
  });
  it('one read failed, another says that something is open: the title stands, the count does not', async () => {
    server = { [ROUTE.packages]: [], [ROUTE.clients]: [], [ROUTE.charges]: { charges: [] }, [ROUTE.connect]: 500 };
    await draw(() => <CoachSetupChecklist look="home" onOpen={() => undefined} />);
    expect(await screen.findByText('Finish setting up')).toBeTruthy();
    expect(words()).not.toMatch(/of 4 done/);
  });
  it('Money: the row Payout settings does not send the coach to finish what may be finished', async () => {
    signal = false;
    await draw(() => <MoneyScreen />);
    const row = await screen.findByTestId('money-payout-settings');
    await screen.findByTestId('money-connect-error');
    expect(within(row).queryByText('Finish Stripe setup first')).toBeNull();
    expect(row.props.accessibilityHint).toBe('Opens Stripe setup');
  });
  it('Money: the row still says it once Stripe has answered that the setup is open', async () => {
    server = { [ROUTE.connect]: { state: 'not_started' } };
    await draw(() => <MoneyScreen />);
    expect(await screen.findByText('Finish Stripe setup first')).toBeTruthy();
  });
});

describe('point 5: the first Calendar', () => {
  const WEEK = { from: '', to: '', timezone: 'UTC', generated_at: '', min_notice_minutes: 0, booking_window_days: 60, sessions: [] as unknown[], stretches: [], full_days: [] };
  const MONDAY = { id: id(5), coach_id: id(1), day_of_week: 1, start_minute: 540, end_minute: 720, session_type_id: null, created_at: '', updated_at: '' };
  const CALL = { id: id(6), coach_id: id(1), name: 'Check-in call', description: null, duration_minutes: 30, auto_approve: false, archived_at: null as string | null };
  const OLD_CALL = { ...CALL, archived_at: '2026-12-20T09:00:00.000Z' };
  const [NONE, LANDS, NOT_YET] = ['No sessions yet', 'Your first booking lands here', 'Clients can\u2019t book you yet.'];
  const HOURS = 'Set the hours you take sessions. Your clients see open times inside them, in their own time.';
  const [SET, ADD] = ['Set your hours', 'Add what clients can book'];
  /** What the page says about bookings, of all it could say: the ring, then the card with its sentence and its way. */
  const said = () => [NONE, LANDS, NOT_YET, HOURS, SET, ADD].filter((line) => screen.queryByText(line));
  const pale = () => !!screen.queryByTestId('calendar-ring-waiting');
  const moment = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  /** An answer that is still on its way until `go`. */
  const later = (answer: unknown) => {
    let go: () => void = () => undefined;
    const held = new Promise((ok) => { go = () => ok(answer); });
    return { held, go: async () => { await act(async () => go()); await quiet(); } };
  };
  const calendar = async (hours: unknown, types: unknown = 404, sessions: unknown[] = []) => {
    server = { [ROUTE.week]: { ...WEEK, sessions }, [ROUTE.sessions]: [], [ROUTE.hours]: hours, [ROUTE.types]: types, [ROUTE.slots]: { timezone: 'UTC', slots: [] } };
    await draw(({ navigation }) => <CoachBookingInboxScreen navigation={navigation} />);
  };
  const open = async (hours: unknown, types?: unknown) => {
    await calendar(hours, types);
    await waitFor(() => expect(screen.getByTestId('calendar-ring').props.accessibilityLabel).toBe(NONE));
    await quiet();
  };
  const pull = () => act(async () => {
    (screen.getByTestId('coach-calendar').props.refreshControl as React.ReactElement<React.ComponentProps<typeof RefreshControl>>).props.onRefresh?.();
  });

  it('no hours: nobody can book, so it says so in the words of the page Hours, with its way to the hours', async () => {
    await open([]);
    expect(said()).toEqual([NONE, NOT_YET, HOURS, SET]);
    expect(screen.getByRole('header', { name: NOT_YET })).toBeTruthy();
    expect(screen.getByText('No sessions today.')).toBeTruthy(); // the heading Today does not stand alone under it
    await fireEvent.press(screen.getByRole('button', { name: SET }));
    expect(ref.getCurrentRoute()).toMatchObject({ name: 'CoachAvailabilityEditor', params: { coachId: id(1) } });
  });
  it.each([['no type', []], ['an archived type alone', [OLD_CALL]]])('hours are set and there is nothing to book, %s: the same card, with the way the page Hours has for it', async (_case, types) => {
    await open([MONDAY], types);
    expect(said()).toEqual([NONE, NOT_YET, ADD]);
    expect(screen.getByRole('header', { name: NOT_YET })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: ADD }));
    expect(ref.getCurrentRoute()).toMatchObject({ name: 'CoachAppointmentTypes', params: { coachId: id(1) } });
  });
  it('hours are set and there is a type to book: the sentence of before, and no card', async () => {
    await open([MONDAY], [OLD_CALL, CALL]);
    expect(said()).toEqual([LANDS]);
  });
  it.each<[string, unknown, unknown]>([['there are hours', 500, [CALL]], ['there is anything to book', [MONDAY], 500]])('not known whether %s: neither of the two is said', async (_case, hours, types) => {
    await open(hours, types);
    expect(said()).toEqual([NONE]);
  });
  it('while the types are being read nothing is claimed, and a card that stands does not go while they are read again', async () => {
    const first = later([]);
    await calendar([MONDAY], first.held);
    await waitFor(() => expect(sent).toContain(ROUTE.types));
    await moment();
    expect([said(), pale()]).toEqual([[], true]);
    await first.go();
    expect([said(), pale()]).toEqual([[NONE, NOT_YET, ADD], false]);
    const again = later([CALL]);
    server[ROUTE.types] = again.held;
    await pull();
    await moment();
    expect([said(), pale()]).toEqual([[NONE, NOT_YET, ADD], false]);
    await again.go();
    expect(said()).toEqual([LANDS]);
  });
  it.each([['hours', ['availability', id(1)]], ['types', ['sessionTypes', id(1), 'all']]])('what the phone had kept of the %s brings no card that goes again', async (which, key) => {
    qc.setQueryData(['scheduling', ...key], [], { updatedAt: Date.now() - 3_600_000 });
    const now = later(which === 'hours' ? [MONDAY] : [CALL]);
    await calendar(which === 'hours' ? now.held : [MONDAY], which === 'hours' ? [CALL] : now.held);
    await waitFor(() => expect(sent).toContain(which === 'hours' ? ROUTE.hours : ROUTE.types));
    await moment();
    expect([said(), pale()]).toEqual([[], true]);
    await now.go();
    expect(said()).toEqual([LANDS]);
  });
  it.each<[string, unknown, unknown, string[]]>([['hours', 500, 404, [NONE, NOT_YET, HOURS, SET]], ['types', [MONDAY], 500, [NONE, NOT_YET, ADD]]])('the %s could not be read, then they can: a pull down brings the way to them', async (which, hours, types, then) => {
    await open(hours, types);
    expect(said()).toEqual([NONE]);
    const answer = later([]);
    server[which === 'hours' ? ROUTE.hours : ROUTE.types] = answer.held;
    await pull();
    await moment();
    expect([said(), pale()]).toEqual([[NONE], false]);
    await answer.go();
    expect(said()).toEqual(then);
  });
  it('hours saved on their page, then a type made on its page: back on the Calendar each is known without a pull', async () => {
    await open([], []);
    await fireEvent.press(screen.getByRole('button', { name: SET }));
    await fireEvent.press((await screen.findAllByText('Add window'))[1]);
    server[ROUTE.hours] = server[ROUTE.setHours] = [MONDAY];
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save availability' })).toBeEnabled());
    await fireEvent.press(screen.getByRole('button', { name: 'Save availability' }));
    await screen.findByText('Saved.');
    await act(async () => { ref.goBack(); });
    await quiet();
    expect(said()).toEqual([NONE, NOT_YET, ADD]);
    await fireEvent.press(screen.getByRole('button', { name: ADD }));
    await fireEvent.press(await screen.findByTestId('coach-types-add'));
    await fireEvent.changeText(screen.getByTestId('coach-type-name'), 'Check-in call');
    server[ROUTE.types] = [CALL];
    server[ROUTE.addType] = CALL;
    await fireEvent.press(screen.getByTestId('coach-type-save'));
    await screen.findByTestId(`coach-type-${CALL.id}`);
    await act(async () => { ref.goBack(); });
    await quiet();
    expect(said()).toEqual([LANDS]);
  });
  it.each<[string, unknown[], unknown[] | null, unknown]>([
    ['no hours', [], null, 500], ['hours and a type', [MONDAY], [CALL], 500], ['a type, and the hours alone can be read', [MONDAY], [CALL], [MONDAY]],
  ])('SMALL-TRUTHS-5-M: the phone had kept %s; what of today cannot be read is not known, so neither is said', async (_case, hours, types, today) => {
    const before = { updatedAt: Date.now() - 3_600_000 };
    qc.setQueryData(['scheduling', 'availability', id(1)], hours, before);
    if (types) qc.setQueryData(['scheduling', 'sessionTypes', id(1), 'all'], types, before);
    await open(today, 500);
    expect(sent).toContain(ROUTE.hours);
    expect(said()).toEqual([NONE]);
  });
  it.each<[string, unknown]>([['answers', [{ ...MONDAY, day_of_week: 6 }]], ['fails', 500]])('SMALL-TRUTHS-5-M: a read of the hours that still runs when the coach goes to set them, and then %s, leaves what is typed there', async (_case, late) => {
    await open([]);
    const slow = later(late);
    server[ROUTE.hours] = slow.held;
    await pull();
    await moment();
    await fireEvent.press(screen.getByRole('button', { name: SET }));
    await fireEvent.press((await screen.findAllByText('Add window'))[1]);
    await fireEvent.press(screen.getAllByText('Add window')[2]);
    expect(screen.getAllByLabelText('Remove window')).toHaveLength(2);
    await slow.go();
    expect(screen.queryAllByLabelText('Remove window')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
  it.each<[string, unknown[], unknown[], string[]]>([
    ['no hours', [], [], [NOT_YET, HOURS, SET]], ['hours and nothing to book', [MONDAY], [], [NOT_YET, ADD, 'Edit hours']], ['hours and a type', [MONDAY], [CALL], ['Edit hours']],
  ])('SMALL-TRUTHS-5-M: %s: the page Hours, opened from the Calendar, says what the Calendar says, also the second time', async (_case, hours, types, lines) => {
    await open(hours, types);
    for (const time of ['first', 'second']) {
      await act(async () => { ref.navigate('CoachHours'); });
      await quiet();
      const page = within(screen.getByTestId('coach-hours'));
      expect([time, ...[NOT_YET, HOURS, ADD, SET, 'Edit hours'].filter((line) => page.queryByText(line))]).toEqual([time, ...lines]);
      await act(async () => { ref.goBack(); });
      await quiet();
    }
  });

  const HK = ['scheduling', 'availability', id(1)], TK = ['scheduling', 'sessionTypes', id(1), 'all'];
  const HOURAGO = { updatedAt: Date.now() - 3_600_000 };
  const count = (r: string) => sent.filter((x) => x === r).length;
  const hoursPage = async () => { await act(async () => { ref.navigate('CoachHours'); }); await quiet(); };
  const lines = () => { const page = within(screen.getByTestId('coach-hours')); return [NOT_YET, HOURS, ADD, SET, 'Edit hours', 'Try again'].filter((l) => page.queryByText(l)); };
  it.only('LO1232 H1: each opening of Hours from the Calendar asks once for hours and once for types', async () => {
    await open([MONDAY], [CALL]);
    const seen: number[][] = [];
    for (let i = 0; i < 3; i += 1) {
      const before = [count(ROUTE.hours), count(ROUTE.types)];
      await hoursPage();
      seen.push([count(ROUTE.hours) - before[0], count(ROUTE.types) - before[1]]);
      await act(async () => { ref.goBack(); });
      await quiet();
    }
    expect(seen).toEqual([[1, 1], [1, 1], [1, 1]]);
  });
  it.only('LO1232 H2: kept "no hours", the read of today fails, a pull brings the card, a later pull that fails leaves it', async () => {
    qc.setQueryData(HK, [], HOURAGO);
    await open(500);
    expect(said()).toEqual([NONE]);
    server[ROUTE.hours] = [];
    await pull(); await quiet();
    expect(said()).toEqual([NONE, NOT_YET, HOURS, SET]);
    server[ROUTE.hours] = 500;
    await pull(); await quiet();
    expect(said()).toEqual([NONE, NOT_YET, HOURS, SET]);
  });
  it.only('LO1232 H3: Hours without a signal claims nothing from the phone; back with a signal it says what is so', async () => {
    qc.setQueryData(HK, [], HOURAGO);
    server = { [ROUTE.hours]: [], [ROUTE.types]: [] };
    signal = false;
    await draw(() => <Text>first page</Text>);
    await hoursPage();
    expect(lines()).toEqual(['Edit hours']);
    signal = true;
    await act(async () => { ref.goBack(); });
    await hoursPage();
    expect(lines()).toEqual([NOT_YET, HOURS, SET]);
  });
  it.only('LO1232 H4: kept hours, Edit hours pressed while the read of the opening runs: what is typed stays', async () => {
    qc.setQueryData(HK, [MONDAY], { updatedAt: Date.now() - 60_000 });
    qc.setQueryData(TK, [CALL], { updatedAt: Date.now() - 5_000 });
    const slow = later([{ ...MONDAY, id: id(50), day_of_week: 6 }]);
    server = { [ROUTE.hours]: slow.held, [ROUTE.types]: [CALL], [ROUTE.slots]: { timezone: 'UTC', slots: [] } };
    await draw(() => <Text>first page</Text>);
    await act(async () => { ref.navigate('CoachHours'); });
    await waitFor(() => expect(sent).toContain(ROUTE.hours));
    await moment();
    await fireEvent.press(screen.getByRole('button', { name: 'Edit hours' }));
    await fireEvent.press((await screen.findAllByText('Add window'))[2]);
    expect(screen.getAllByLabelText('Remove window')).toHaveLength(2);
    await slow.go();
    expect(screen.getAllByLabelText('Remove window')).toHaveLength(2);
  });
  it.only('LO1232 H5: Set your hours while a read runs, then Back without a save: the card and its way still stand', async () => {
    await open([]);
    const slow = later([]);
    server[ROUTE.hours] = slow.held;
    await pull(); await moment();
    await fireEvent.press(screen.getByRole('button', { name: SET }));
    await screen.findAllByText('Add window');
    server[ROUTE.hours] = [];
    await act(async () => { ref.goBack(); });
    await quiet();
    expect(said()).toEqual([NONE, NOT_YET, HOURS, SET]);
  });
  it.only('LO1232 H6 (for information): the hours read more than five minutes ago, the editor reads itself: the same hours, then a failure', async () => {
    await open([]);
    qc.setQueryData(HK, [], { updatedAt: Date.now() - 360_000 });
    await quiet();
    const slow = later([]);
    server[ROUTE.hours] = slow.held;
    await fireEvent.press(screen.getByRole('button', { name: SET }));
    await fireEvent.press((await screen.findAllByText('Add window'))[1]);
    await slow.go();
    expect(screen.getAllByLabelText('Remove window')).toHaveLength(1);
  });
  it('a coach who has a session is asked for neither, also not by a pull', async () => {
    const start = new Date();
    await calendar([], [], [{
      id: id(9), client_id: id(2), coach_id: id(1), status: 'scheduled', title: 'Check-in call', session_type: { name: 'Check-in call' }, client_name: 'Jo Park',
      start_at: start.toISOString(), end_at: new Date(+start + 1_800_000).toISOString(), video_url: null, meeting_link_status: 'pending',
    }]);
    await screen.findByTestId(`calendar-row-${id(9)}`);
    await quiet();
    await pull();
    await quiet();
    expect(sent.filter((route) => route === ROUTE.week)).toHaveLength(2);
    expect(said()).toEqual([]);
    expect(sent.filter((route) => /availability|session-types/.test(route))).toEqual([]);
  });
});

it('point 6: an empty Meal plans page names the tab where clients see one: You', async () => {
  server = { [ROUTE.plans]: [], [ROUTE.meals]: [] };
  await draw(() => <MealPlansHome tab="plans" onTab={() => undefined} />);
  await screen.findByText('No day plans yet.');
  expect(words()).toContain('Clients see it in You, under Meal plan.');
  expect(words()).not.toMatch(/\bin More\b/);
});

describe('point 7: the block Recipe of a meal', () => {
  const meal = (recipe_id: string | null) => ({
    id: id(6), coach_id: id(1), name: 'Overnight oats', description: null, calories_kcal: 380, protein_g: 18, carbs_g: 52, fats_g: 10,
    archived_at: null, swap_template_ids: [], recipe_id,
  });
  const oats = { id: id(7), title: 'Protein oats', servings: 1, calories: 380, protein: 18, carbs: 52, fat: 10, is_public: true, created_by_id: id(1), allergens: [], allergens_declared: true };
  const editor = (params?: object) => draw((p) => <CoachMealTemplatesScreen {...p} />, params);
  it.each<[string, unknown]>([['no recipe', []], ['a read that fails', 500]])('a new meal, with %s: no block, no words that recipes cannot be made', async (_case, recipes) => {
    server = { [ROUTE.meals]: [], [ROUTE.recipes]: recipes };
    await editor();
    await screen.findByText('Details');
    await quiet();
    expect(screen.queryByRole('header', { name: 'Recipe' })).toBeNull();
    expect(words()).not.toMatch(/recipe/i);
  });
  it('a meal that has a recipe keeps showing it, also right after Remove link', async () => {
    server = { [ROUTE.meals]: [meal(id(7))], [ROUTE.recipes]: [oats] };
    await editor({ mealId: id(6) });
    expect(await screen.findByText('Protein oats')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Remove link' }));
    expect(screen.getByRole('button', { name: 'Link a recipe' })).toBeTruthy();
  });
});

describe('point 8: the client tab Challenges', () => {
  const challenge = {
    id: id(8), workspace_id: WS, cohort_id: null, created_by_user_id: id(1), title: 'Walk week', description: null, status: 'active', starts_at: null, ends_at: null,
    metric_key: null, target_value: null, unit: null, leaderboard_enabled: false, created_at: '2026-12-20T09:00:00.000Z', updated_at: '2026-12-20T09:00:00.000Z', archived: false,
  };
  const open = async (challenges: unknown) => {
    await setUserCache(CLIENT);
    server = { [ROUTE.me]: ME, [ROUTE.spaces]: SPACES, [ROUTE.workspace]: { id: WS, name: 'Strength Club', about: null }, [ROUTE.challenges]: challenges };
    await draw(() => <CommunityHomeScreen />);
    await screen.findByTestId('community-home-list');
    await quiet();
  };
  it.each<[string, unknown]>([['there is none to show', { challenges: [], next_cursor: null }], ['it is not known', 500]])('is not there while %s, and with Home alone there is no switch', async (_case, answer) => {
    await open(answer);
    expect(screen.queryAllByRole('tab')).toEqual([]);
    expect(words()).not.toMatch(/Challenges/);
  });
  it('is there with one to show, and opens the list', async () => {
    await open({ challenges: [challenge], next_cursor: null });
    await fireEvent.press(await screen.findByTestId('community-home-tab-challenges'));
    expect(await screen.findByText('Walk week')).toBeTruthy();
  });
  it('comes with the first challenge, when the page is back in front', async () => {
    await open({ challenges: [], next_cursor: null });
    await act(async () => { ref.navigate('CommunityDmList'); });
    server[ROUTE.challenges] = { challenges: [challenge], next_cursor: null };
    await act(async () => { ref.goBack(); });
    expect(await screen.findByTestId('community-home-tab-challenges')).toBeTruthy();
  });
});

describe('point 9: the quick sheet of a client', () => {
  const jo = { id: id(2), firstName: 'Jo', lastName: 'Park', name: 'Jo Park', email: 'jo@example.com', role: 'student', status: 'active', createdAt: '2026-12-20T09:00:00Z', activity: null } as unknown as RosterClient;
  // Without payments: the case "Payments off" of ClientPeekK1C196 (the job "All switches on" answers every server switch with on).
  it('every pill opens something', async () => {
    server = { [ROUTE.flags]: { flags: { coach_payment_actions: true }, evaluated_at: '2026-12-24T09:00:00.000Z' } };
    const opened = jest.fn();
    await draw(() => <ClientPeekSheet client={jo} onClose={() => undefined} onOpen={opened} onNudge={() => undefined} pair="open" />);
    await screen.findByTestId('peek-chip-Payments');
    await quiet();
    const drawn = screen.getAllByTestId(/^peek-chip-/);
    expect(drawn.map((c) => c.props.accessibilityLabel)).toEqual(['Food log', 'Workouts', 'Payments', 'Full profile']);
    for (const pill of drawn) await fireEvent.press(pill);
    expect(opened).toHaveBeenCalledTimes(4);
  });
});

describe('point 10: no line names the other phone', () => {
  const BOTH = /Apple Health or Health Connect|Keychain|Keystore/;
  it('a client file without health data', async () => {
    await draw(() => <HealthFitnessEmptyState tone={'light' as never} reduceMotion />);
    expect(words()).toContain('When your client connects a health app, their activity, heart rate and workouts show here.');
    expect(words()).not.toMatch(BOTH);
  });
  it('the Trust center', async () => {
    await draw(({ navigation }) => <TrustCenterScreen navigation={navigation} />);
    await quiet();
    expect(words()).toContain('Authentication tokens use the phone\u2019s own secure storage.');
    expect(words()).not.toMatch(BOTH);
  });
});
