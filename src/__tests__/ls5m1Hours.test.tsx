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

describe('LS lens: hours', () => {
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


  afterEach(() => { jest.restoreAllMocks(); });
  const real = Date.now.bind(Date);
  const on = (minutes: number) => jest.spyOn(Date, 'now').mockImplementation(() => real() + minutes * 60_000);
  const type = async () => {
    await fireEvent.press((await screen.findAllByText('Add window'))[1]);
    expect(screen.getAllByLabelText('Remove window')).toHaveLength(1);
  };
  it.each(['Calendar', 'page Hours'])('H1: the %s has stood open for six minutes, the coach goes to set the hours, and the read of the editor itself fails late: what is typed stays', async (from) => {
    await open([], []);
    if (from === 'page Hours') { await act(async () => { ref.navigate('CoachHours'); }); await quiet(); }
    on(6);
    const slow = later(500);
    server[ROUTE.hours] = slow.held;
    const page = from === 'Calendar' ? screen : within(screen.getByTestId('coach-hours'));
    await fireEvent.press(page.getByRole('button', { name: SET }));
    await type();
    await slow.go();
    expect(screen.queryAllByLabelText('Remove window')).toHaveLength(1);
  });
  it('H2: the coach stops the read on the way to the editor and comes back without saving: the page says what is true now', async () => {
    await open([], []);
    const slow = later([MONDAY]);
    server[ROUTE.hours] = slow.held;
    await pull();
    await moment();
    await fireEvent.press(screen.getByRole('button', { name: SET }));
    await screen.findAllByText('Add window');
    server[ROUTE.hours] = [MONDAY];
    server[ROUTE.types] = [CALL];
    await act(async () => { ref.goBack(); });
    await quiet();
    expect(said()).toEqual([LANDS]);
    await slow.go();
    expect(said()).toEqual([LANDS]);
  });
  it('H3: the hours are saved, then the signal goes: back on the Calendar nobody is sent to set them', async () => {
    await open([], []);
    await fireEvent.press(screen.getByRole('button', { name: SET }));
    await type();
    server[ROUTE.setHours] = [MONDAY];
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save availability' })).toBeEnabled());
    server[ROUTE.hours] = 500;
    server[ROUTE.types] = 500;
    await fireEvent.press(screen.getByRole('button', { name: 'Save availability' }));
    await waitFor(() => expect(sent).toContain(ROUTE.setHours));
    await quiet();
    await act(async () => { ref.goBack(); });
    await quiet();
    expect(said()).toEqual([NONE]);
  });
  it('H3b: the hours are saved and the read after it fails: the editor says that they are saved', async () => {
    await open([], []);
    await fireEvent.press(screen.getByRole('button', { name: SET }));
    await type();
    server[ROUTE.setHours] = [MONDAY];
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save availability' })).toBeEnabled());
    server[ROUTE.hours] = 500;
    await fireEvent.press(screen.getByRole('button', { name: 'Save availability' }));
    await waitFor(() => expect(sent).toContain(ROUTE.setHours));
    await quiet();
    expect(screen.queryByText('Saved.')).toBeTruthy();
  });
  it('H4: old hours of the phone and a read of today that fails, then a pull with a signal: what is true now comes, hours and types', async () => {
    const before = { updatedAt: real() - 3_600_000 };
    qc.setQueryData(['scheduling', 'availability', id(1)], [], before);
    qc.setQueryData(['scheduling', 'sessionTypes', id(1), 'all'], [CALL], before);
    await open(500, 500);
    expect(said()).toEqual([NONE]);
    server[ROUTE.hours] = [MONDAY];
    server[ROUTE.types] = [];
    await pull();
    await quiet();
    expect(said()).toEqual([NONE, NOT_YET, ADD]);
    server[ROUTE.types] = [CALL];
    await pull();
    await quiet();
    expect(said()).toEqual([LANDS]);
  });
  it('H5: old "no hours" of the phone while the read of today fails: the page Hours does not say it either, and "None" is not said of the types', async () => {
    const before = { updatedAt: real() - 3_600_000 };
    qc.setQueryData(['scheduling', 'availability', id(1)], [], before);
    qc.setQueryData(['scheduling', 'sessionTypes', id(1), 'all'], [], before);
    await open(500, 500);
    await act(async () => { ref.navigate('CoachHours'); });
    await quiet();
    const page = within(screen.getByTestId('coach-hours'));
    expect([NOT_YET, HOURS, ADD, SET, 'None'].filter((line) => page.queryByText(line))).toEqual([]);
    expect(page.getByText('Edit hours')).toBeTruthy();
  });
  it('H6: another coach was on this phone, without hours: the one who is here now, with hours and a type, reads nothing of it', async () => {
    qc.setQueryData(['scheduling', 'availability', id(9)], []);
    qc.setQueryData(['scheduling', 'sessionTypes', id(9), 'all'], []);
    const [h, t] = [later([MONDAY]), later([CALL])];
    await calendar(h.held, t.held);
    await waitFor(() => expect(sent).toContain(ROUTE.hours));
    await moment();
    expect(said()).toEqual([]);
    void h.go();
    await waitFor(() => expect(sent).toContain(ROUTE.types));
    await t.go();
    expect(said()).toEqual([LANDS]);
    await act(async () => { ref.navigate('CoachHours'); });
    await quiet();
    expect(within(screen.getByTestId('coach-hours')).queryByText(NOT_YET)).toBeNull();
  });
  it('H7: each opening of the page Hours asks for the hours and for the types once, not twice', async () => {
    await open([MONDAY], [CALL]);
    sent = [];
    await act(async () => { ref.navigate('CoachHours'); });
    await quiet();
    expect([sent.filter((r) => r === ROUTE.hours).length, sent.filter((r) => r === ROUTE.types).length]).toEqual([1, 1]);
  });
});
