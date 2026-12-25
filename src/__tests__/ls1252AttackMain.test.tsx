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

jest.mock('../screens/coach/CoachAvailabilityEditorScreen', () => require('../screens/coach/LsMainEditor'));
jest.mock('../screens/coach/CalendarFirstSteps', () => require('../screens/coach/LsMainFirstSteps'));
jest.mock('../hooks/useScheduling', () => require('../hooks/lsMainScheduling'));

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

describe('LS-1252: attack, with the three files of main', () => {
  const WEEK = { from: '', to: '', timezone: 'UTC', generated_at: '', min_notice_minutes: 0, booking_window_days: 60, sessions: [] as unknown[], stretches: [], full_days: [] };
  const MONDAY = { id: id(5), coach_id: id(1), day_of_week: 1, start_minute: 540, end_minute: 720, session_type_id: null, created_at: '', updated_at: '' };
  const CALL = { id: id(6), coach_id: id(1), name: 'Check-in call', description: null, duration_minutes: 30, auto_approve: false, archived_at: null as string | null };
  const OLD_CALL = { ...CALL, archived_at: '2026-12-20T09:00:00.000Z' };
  const [NONE, LANDS, NOT_YET] = ['No sessions yet', 'Your first booking lands here', 'Clients can\u2019t book you yet.'];
  const HOURS = 'Set the hours you take sessions. Your clients see open times inside them, in their own time.';
  const [SET, ADD] = ['Set your hours', 'Add what clients can book'];
  const ADD_ROW = new RegExp(`^${ADD}`); // COACH-CALENDAR-FIRST-M: the second of the three first steps, with its grey line
  /** What the page says about bookings, of all it could say: the ring, then the first steps with their sentence and their way. */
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


  const SHORT = 'Your hours are shorter than your sessions.';
  const typePage = async (name = 'Check-in call') => {
    await act(async () => { ref.navigate('CoachAppointmentTypes', { coachId: id(1) }); });
    await fireEvent.press(await screen.findByTestId('coach-types-add'));
    await fireEvent.changeText(screen.getByTestId('coach-type-name'), name);
  };
  const back = async () => { await act(async () => { ref.goBack(); }); await quiet(); };
  const posts = () => sent.filter((s) => s === ROUTE.addType).length;

  it('A1 a type is saved while the first read of the list still runs, and that read left the server before the save', async () => {
    const first = later([]);
    await calendar([MONDAY], first.held);
    await waitFor(() => expect(sent).toContain(ROUTE.types));
    await typePage();
    server[ROUTE.addType] = CALL;
    server[ROUTE.types] = [CALL]; // whoever asks from now on gets the truth
    await fireEvent.press(screen.getByTestId('coach-type-save'));
    await waitFor(() => expect(!!screen.queryByTestId('coach-type-save')).toBe(false));
    await first.go();
    const empty = !!screen.queryByTestId('coach-types-empty');
    await act(async () => { ref.goBack(); });
    await moment();
    const calendarSays = said();
    await quiet();
    expect([empty, calendarSays, said()]).toEqual([false, [LANDS], [LANDS]]);
  });

  it('A2 hours typed while a save runs: they stay, and the page does not call them saved', async () => {
    await open([MONDAY], [CALL]);
    await act(async () => { ref.navigate('CoachAvailabilityEditor', { coachId: id(1) }); });
    await quiet();
    await fireEvent.press((await screen.findAllByText('Add window'))[1]);
    const slow = later([MONDAY, { ...MONDAY, id: id(7), day_of_week: 0, start_minute: 540, end_minute: 600 }]);
    server[ROUTE.setHours] = slow.held;
    server[ROUTE.hours] = slow.held;
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save availability' })).toBeEnabled());
    await fireEvent.press(screen.getByRole('button', { name: 'Save availability' }));
    await moment();
    await fireEvent.press(screen.getAllByText('Add window')[4]);
    expect(screen.getAllByLabelText('Remove window')).toHaveLength(3);
    await slow.go();
    expect(screen.getAllByLabelText('Remove window')).toHaveLength(3);
    expect(!!screen.queryByText('Saved.')).toBe(false);
  });
  it('A3 hours changed after a save that is over: the page does not go on calling them saved (as on main?)', async () => {
    await open([MONDAY], [CALL]);
    await act(async () => { ref.navigate('CoachAvailabilityEditor', { coachId: id(1) }); });
    await quiet();
    server[ROUTE.setHours] = [MONDAY];
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save availability' })).toBeEnabled());
    await fireEvent.press(screen.getByRole('button', { name: 'Save availability' }));
    await screen.findByText('Saved.');
    await fireEvent.press(screen.getAllByText('Add window')[4]);
    expect(!!screen.queryByText('Saved.')).toBe(false);
  });

  it('A4 the phone had kept an older list of types; a type is saved and today\u2019s list cannot be read: the older rows are not called today\u2019s', async () => {
    const hour = { ...MONDAY, end_minute: 600 };
    qc.setQueryData(['scheduling', 'sessionTypes', id(1), 'all'], [{ ...CALL, id: id(20), duration_minutes: 90 }], { updatedAt: Date.now() - 20 * 3_600_000 });
    await open([hour], 500);
    expect(said()).toEqual([NONE]);
    await typePage('Long call');
    server[ROUTE.addType] = { ...CALL, id: id(21), duration_minutes: 240 };
    await fireEvent.press(screen.getByTestId('coach-type-save'));
    await waitFor(() => expect(!!screen.queryByTestId('coach-type-save')).toBe(false));
    await back();
    expect([said().includes(NOT_YET), !!screen.queryByText(SHORT)]).toEqual([false, false]);
  });

  it('A5 the rules answer is no rules (a sign-in page of a network): their line says nothing', async () => {
    const rulesRoute = 'GET /scheduling/coach/booking-options';
    server = { [ROUTE.week]: WEEK, [ROUTE.sessions]: [], [ROUTE.hours]: [], [ROUTE.types]: [], [ROUTE.slots]: { timezone: 'UTC', slots: [] }, [rulesRoute]: '<html>Sign in to this network</html>' };
    await draw(({ navigation }) => <CoachBookingInboxScreen navigation={navigation} />);
    await quiet();
    expect(said()).toContain(NOT_YET);
    expect(words().match(/[^|]*(NaN|undefined)[^|]*/g)).toBeNull();
  });

  it.each([400, 403, 500])('A6 the server refuses the type (%i): nothing stands in the list, and the Calendar still says that nobody can book', async (status) => {
    await open([MONDAY], []);
    await typePage();
    server[ROUTE.addType] = status;
    await fireEvent.press(screen.getByTestId('coach-type-save'));
    await screen.findByTestId('coach-type-error');
    await fireEvent.press(screen.getByLabelText('Close'));
    await quiet();
    expect([!!screen.queryByTestId('coach-types-empty'), screen.queryAllByTestId(/^coach-type-edit-/).length]).toEqual([true, 0]);
    await back();
    expect(said()).toEqual([NONE, NOT_YET, ADD]);
  });

  it('A7 the server answers the save with other values than were sent: those of the server count', async () => {
    await open([MONDAY], []);
    await typePage();
    server[ROUTE.types] = 500;
    server[ROUTE.addType] = { ...CALL, name: 'Named by the server', duration_minutes: 240 };
    await fireEvent.press(screen.getByTestId('coach-type-save'));
    await waitFor(() => expect(!!screen.queryByTestId('coach-type-save')).toBe(false));
    await screen.findByText('Named by the server');
    await back();
    expect([said(), screen.queryAllByText(SHORT).length]).toEqual([[NONE, NOT_YET, HOURS, SET, ADD], 1]);
  });

  it.each(['cannot be read again', 'is still being read, with the type active in it'])('A8 the type is archived right after it was saved, and the list %s', async (how) => {
    await open([MONDAY], []);
    await typePage();
    server[ROUTE.addType] = CALL;
    const slow = later([CALL]);
    server[ROUTE.types] = how === 'cannot be read again' ? 500 : slow.held;
    await fireEvent.press(screen.getByTestId('coach-type-save'));
    await waitFor(() => expect(!!screen.queryByTestId('coach-type-save')).toBe(false));
    await moment();
    server[`PATCH /scheduling/session-types/${CALL.id}`] = OLD_CALL;
    if (how !== 'cannot be read again') server[ROUTE.types] = [OLD_CALL];
    await fireEvent.press(screen.getByTestId(`coach-type-archive-${CALL.id}`));
    await screen.findByText('Restore');
    await slow.go();
    expect(screen.queryAllByText('Restore')).toHaveLength(1);
    await back();
    expect(said()).toEqual([NONE, NOT_YET, ADD]);
  });

  it('A9 Save pressed twice before the answer: one type is sent and one stands', async () => {
    await open([MONDAY], []);
    await typePage();
    const slow = later(CALL);
    server[ROUTE.addType] = slow.held;
    server[ROUTE.types] = 500;
    await fireEvent.press(screen.getByTestId('coach-type-save'));
    await fireEvent.press(screen.getByTestId('coach-type-save'));
    await slow.go();
    expect([posts(), screen.queryAllByTestId(/^coach-type-edit-/).length]).toEqual([1, 1]);
  });

  it('A10 the save of the first coach answers when another coach is signed in: nothing of it reaches the second', async () => {
    await open([MONDAY], []);
    await typePage();
    const slow = later(CALL);
    server[ROUTE.addType] = slow.held;
    await fireEvent.press(screen.getByTestId('coach-type-save'));
    await moment();
    await cleanup();
    await setUserCache({ ...COACH, id: id(30), email: 'kim@example.com', name: 'Kim Vale' } as CurrentUser);
    server = { ...server, [`GET /scheduling/coaches/${id(30)}/availability`]: [{ ...MONDAY, coach_id: id(30) }], [`GET /scheduling/coaches/${id(30)}/session-types`]: [] };
    await draw(({ navigation }) => <CoachBookingInboxScreen navigation={navigation} />);
    await quiet();
    expect(said()).toEqual([NONE, NOT_YET, ADD]);
    await slow.go();
    expect(said()).toEqual([NONE, NOT_YET, ADD]);
  });

  it.each([['the types', 'CoachAppointmentTypes'], ['the hours', 'CoachAvailabilityEditor']])('A11 %s answer with a page that is no list: Calendar stands (point 2), and the page behind the step stands too', async (which, route) => {
    const html = '<html>Sign in to this network</html>';
    await open(which === 'the hours' ? html : [], which === 'the types' ? html : []);
    expect(said()).toContain(NOT_YET);
    let broke = '';
    const quietly = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try { await act(async () => { ref.navigate(route, { coachId: id(1) }); }); await quiet(); } catch (e) { broke = (e as Error).message.slice(0, 80); }
    quietly.mockRestore();
    expect(broke).toBe('');
  });

  it('A12 a length made shorter on its page: the line and the steps go at once, also when the list cannot be read again', async () => {
    const LONG = { ...CALL, duration_minutes: 240 };
    await open([MONDAY], [LONG]);
    expect(screen.queryAllByText(SHORT)).toHaveLength(1);
    await act(async () => { ref.navigate('CoachAppointmentTypes', { coachId: id(1) }); });
    await fireEvent.press(await screen.findByTestId(`coach-type-edit-${CALL.id}`));
    await fireEvent.changeText(screen.getByTestId('coach-type-duration'), '60');
    server[ROUTE.types] = 500;
    server[`PATCH /scheduling/session-types/${CALL.id}`] = { ...CALL, duration_minutes: 60 };
    await fireEvent.press(screen.getByTestId('coach-type-save'));
    await waitFor(() => expect(!!screen.queryByTestId('coach-type-save')).toBe(false));
    await back();
    expect(said()).toEqual([LANDS]);
  });

  it('A13 hours over midnight and in another zone of the coach: 23:00 to 24:00 with 0:00 to 1:00 is two hours of one, not one of two', async () => {
    const late = [{ ...MONDAY, start_minute: 1380, end_minute: 1440 }, { ...MONDAY, id: id(7), day_of_week: 2, start_minute: 0, end_minute: 60 }];
    await calendar(late, [{ ...CALL, duration_minutes: 90 }]);
    server[ROUTE.slots] = { timezone: 'Pacific/Auckland', slots: [] };
    await quiet();
    expect([said().includes(NOT_YET), screen.queryAllByText(SHORT).length]).toEqual([true, 1]);
    server[ROUTE.types] = [{ ...CALL, duration_minutes: 60 }];
    await pull();
    await quiet();
    expect(said()).toEqual([LANDS]);
  });
});
