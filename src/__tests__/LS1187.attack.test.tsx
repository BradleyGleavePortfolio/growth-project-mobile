/** LS lens, growth-project-mobile#1187 round 1: attacks on "Clients can't book you yet." with the real pages behind the steps. */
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
  const found = route in server ? server[route] : 404;
  const held = await (typeof found === 'function' ? (found as (p: unknown) => unknown)(config.params) : found);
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


import CoachBookingOptionsScreen from '../screens/coach/CoachBookingOptionsScreen';
void CoachBookingOptionsScreen;
describe('LS 1187', () => {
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


  const RULES = 'GET /scheduling/coach/booking-options';
  const back = async () => { await act(async () => { ref.goBack(); }); };
  const stand = () => !!screen.queryByText(NOT_YET);
  const start = new Date();
  const SESSION = {
    id: id(9), client_id: id(2), coach_id: id(1), status: 'scheduled', title: 'Check-in call', session_type: { name: 'Check-in call' }, client_name: 'Jo Park',
    start_at: start.toISOString(), end_at: new Date(+start + 1_800_000).toISOString(), video_url: null, meeting_link_status: 'pending',
  };
  const makeType = async (then: unknown) => {
    await fireEvent.press(screen.getByRole('button', { name: ADD_ROW }));
    await fireEvent.press(await screen.findByTestId('coach-types-add'));
    await fireEvent.changeText(screen.getByTestId('coach-type-name'), 'Check-in call');
    server[ROUTE.types] = then;
    server[ROUTE.addType] = CALL;
    await fireEvent.press(screen.getByTestId('coach-type-save'));
    await waitFor(() => expect(screen.queryByTestId('coach-type-save')).toBeNull());
    await moment();
  };

  it('A1 a type was made and its list cannot be read again: back on the Calendar the page does not say that clients cannot book', async () => {
    await open([MONDAY], []);
    expect(stand()).toBe(true);
    await makeType(500);
    await quiet();
    await back();
    await quiet();
    expect(said()).not.toContain(NOT_YET);
  });
  it('A2 a type was made and its list is still being read: back on the Calendar the page does not say that clients cannot book', async () => {
    await open([MONDAY], []);
    const slow = later([CALL]);
    await makeType(slow.held);
    await back();
    await moment();
    const then = said();
    await slow.go();
    expect(said()).toEqual([LANDS]);
    expect(then).not.toContain(NOT_YET);
  });
  it('A3 hours were saved and cannot be read again: step 1 is done all the same', async () => {
    await open([], []);
    await fireEvent.press(screen.getByRole('button', { name: SET }));
    await fireEvent.press((await screen.findAllByText('Add window'))[1]);
    server[ROUTE.setHours] = [MONDAY];
    server[ROUTE.hours] = 500;
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save availability' })).toBeEnabled());
    await fireEvent.press(screen.getByRole('button', { name: 'Save availability' }));
    await quiet();
    await back();
    await quiet();
    expect(said()).toEqual([NONE, NOT_YET, ADD]);
  });
  it.each([['hours', '<html>sign in</html>', [CALL]], ['types', [MONDAY], '<html>sign in</html>']])('A4 the read of the %s answers with a page that is no list: the week stands', async (_which, hours, types) => {
    await calendar(hours, types, [SESSION]);
    await screen.findByTestId(`calendar-row-${id(9)}`);
    await quiet();
    expect([!!screen.queryByTestId(`calendar-row-${id(9)}`), stand()]).toEqual([true, false]);
  });
  it('A5 a request for a later week, none in this one: the steps stand and the request is on the page', async () => {
    const far = { ...SESSION, status: 'requested', start_at: new Date(+start + 12 * 86_400_000).toISOString(), end_at: new Date(+start + 12 * 86_400_000 + 1_800_000).toISOString(), request_expires_at: new Date(+start + 86_400_000).toISOString() };
    const drawn = calendar([], []);
    server[ROUTE.sessions] = (p: { status?: string } | undefined) => (p?.status === 'requested' ? [far] : []);
    await drawn;
    await quiet();
    await waitFor(() => expect(screen.queryByTestId('calendar-waiting')).toBeTruthy());
    expect([stand(), !!screen.queryByRole('header', { name: /^Today/ })]).toEqual([true, true]);
  });
  it('A6 the only type is archived on its page while the list cannot be read again: the steps are back; restored, they go', async () => {
    await open([MONDAY], [CALL]);
    expect(said()).toEqual([LANDS]);
    const patch = `PATCH /scheduling/session-types/${CALL.id}`;
    for (const [button, answer, lines] of [['archive', OLD_CALL, [NONE, NOT_YET, ADD]], ['archive', CALL, [LANDS]]] as const) {
      await act(async () => { ref.navigate('CoachAppointmentTypes', { coachId: id(1) }); });
      const press = await screen.findByTestId(`coach-type-${button}-${CALL.id}`);
      server[patch] = answer;
      server[ROUTE.types] = 500;
      await fireEvent.press(press);
      await quiet();
      await back();
      await quiet();
      expect(said()).toEqual(lines);
    }
  });
  it('A7 the rules could not be read; back on the page they are asked again and their line comes', async () => {
    await calendar([], []);
    server[RULES] = 500;
    await quiet();
    expect([stand(), !!screen.queryByText(/notice/)]).toEqual([true, false]);
    server[RULES] = { min_notice_minutes: 60, booking_window_days: 30 };
    await act(async () => { ref.navigate('CoachHours'); });
    await quiet();
    await back();
    await quiet();
    expect(screen.getByText('Now 1 hour notice, up to 30 days ahead')).toBeTruthy();
  });
  it('A8 the tabs: no steps on Day and Requests, and they stand again on Week', async () => {
    await open([], []);
    for (const [tab, there] of [['Day', false], ['Requests', false], ['Week', true]] as const) {
      await fireEvent.press(screen.getByRole('tab', { name: tab }));
      await quiet();
      expect([tab, stand()]).toEqual([tab, there]);
    }
  });
  it('A9 what the phone had kept says that nobody can book, today says the opposite and is slow: the sentence never stands', async () => {
    const before = { updatedAt: Date.now() - 3_600_000 };
    qc.setQueryData(['scheduling', 'availability', id(1)], [], before);
    qc.setQueryData(['scheduling', 'sessionTypes', id(1), 'all'], [], before);
    let [goHours, goTypes] = [(): void => undefined, (): void => undefined];
    const hours = new Promise((ok) => { goHours = () => ok([MONDAY]); });
    const types = new Promise((ok) => { goTypes = () => ok([CALL]); });
    await calendar(hours, types);
    await waitFor(() => expect(sent).toContain(ROUTE.types));
    const seen: string[][] = [];
    await moment(); seen.push(said());
    await act(async () => goHours()); await moment(); seen.push(said());
    await act(async () => goTypes()); await quiet(); seen.push(said());
    expect(seen).toEqual([[], [], [LANDS]]);
  });
  it('A10 for the record: hours shorter than the only type (180 minutes of hours, 240 of type) read as bookable', async () => {
    await open([MONDAY], [{ ...CALL, duration_minutes: 240 }]);
    expect(said()).toEqual([LANDS]);
  });
  it.each<[string, unknown[], number]>([['the same as the phone had kept', [], 2], ['something else than the phone had kept', [{ ...MONDAY, day_of_week: 6 }], 2]])('A11 row 1 pressed while the hours are not known yet, today says %s: the open editor keeps what is typed', async (_case, today, left) => {
    qc.setQueryData(['scheduling', 'availability', id(1)], [], { updatedAt: Date.now() - 3_600_000 });
    const slow = later(today);
    await calendar(slow.held, []);
    await waitFor(() => expect(stand()).toBe(true));
    await fireEvent.press(screen.getByTestId('calendar-step-hours'));
    await fireEvent.press((await screen.findAllByText('Add window'))[1]);
    await fireEvent.press(screen.getAllByText('Add window')[2]);
    expect(screen.getAllByLabelText('Remove window')).toHaveLength(2);
    await slow.go();
    expect(screen.queryAllByLabelText('Remove window')).toHaveLength(left);
  });
  it('A12 the page Hours of today, opened with the same kept answer: the same', async () => {
    qc.setQueryData(['scheduling', 'availability', id(1)], [], { updatedAt: Date.now() - 3_600_000 });
    const slow = later([{ ...MONDAY, day_of_week: 6 }]);
    server = { [ROUTE.hours]: slow.held, [ROUTE.types]: [], [ROUTE.slots]: { timezone: 'UTC', slots: [] } };
    await draw(({ navigation, route }) => <CoachHoursScreen navigation={navigation} route={route} />);
    await fireEvent.press(await screen.findByRole('button', { name: /Edit hours|Set your hours/ }));
    await fireEvent.press((await screen.findAllByText('Add window'))[1]);
    await fireEvent.press(screen.getAllByText('Add window')[2]);
    expect(screen.getAllByLabelText('Remove window')).toHaveLength(2);
    await slow.go();
    expect(screen.queryAllByLabelText('Remove window')).toHaveLength(2);
  });
});
