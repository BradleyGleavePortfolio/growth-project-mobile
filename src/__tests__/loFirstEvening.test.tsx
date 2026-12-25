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

// Every draw of the first card, so that a card that stands for one frame alone is seen too.
const mockDrawn: string[] = [];
jest.mock('../screens/coach/meals/mealUi', () => {
  const actual = jest.requireActual('../screens/coach/meals/mealUi');
  const { createElement } = jest.requireActual('react');
  return { ...actual, FirstCard: (p: { title: string }) => { mockDrawn.push(p.title); return createElement(actual.FirstCard, p); } };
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

describe('LO round 1: the first evening', () => {
  const WEEK = { from: '', to: '', timezone: 'America/New_York', generated_at: '', min_notice_minutes: 0, booking_window_days: 60, sessions: [] as unknown[], stretches: [], full_days: [] };
  const HOUR = { id: id(5), coach_id: id(1), day_of_week: 1, start_minute: 540, end_minute: 600, session_type_id: null, created_at: '', updated_at: '' };
  const LONG = { id: id(6), coach_id: id(1), name: 'Deep dive', description: null, duration_minutes: 90, auto_approve: false, archived_at: null as string | null };
  const CALL = { ...LONG, id: id(7), name: 'Check-in call', duration_minutes: 30 };
  const [NONE, LANDS, NOT_YET] = ['No sessions yet', 'Your first booking lands here', 'Clients can\u2019t book you yet.'];
  const [SET, ADD, SHORT] = ['Set your hours', 'Add what clients can book', 'Your hours are shorter than your sessions.'];
  const said = () => [NONE, LANDS, NOT_YET, SET, ADD, SHORT].filter((line) => screen.queryByText(line));
  const moment = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  const later = (answer: unknown) => {
    let go: () => void = () => undefined;
    const held = new Promise((ok) => { go = () => ok(answer); });
    return { held, go: async () => { await act(async () => go()); await moment(); } };
  };
  const calendar = async (hours: unknown, types: unknown) => {
    server = { [ROUTE.week]: WEEK, [ROUTE.sessions]: [], [ROUTE.hours]: hours, [ROUTE.types]: types, [ROUTE.slots]: { timezone: 'America/New_York', slots: [] } };
    await draw(({ navigation }) => <CoachBookingInboxScreen navigation={navigation} />);
  };
  const open = async (hours: unknown, types: unknown) => {
    await calendar(hours, types);
    await waitFor(() => expect(screen.getByTestId('calendar-ring').props.accessibilityLabel).toBe(NONE));
    await quiet();
  };
  const toTypes = async () => { await fireEvent.press(screen.getByTestId('calendar-step-types')); await screen.findByTestId('coach-types-add'); };
  const make = async (name = 'Check-in call') => {
    await fireEvent.press(screen.getByTestId('coach-types-add'));
    await fireEvent.changeText(screen.getByTestId('coach-type-name'), name);
    await fireEvent.press(screen.getByTestId('coach-type-save'));
  };
  const backHome = async () => { await act(async () => { ref.goBack(); }); await moment(); };
  const clocks = () => screen.queryAllByText(/^\d\d:\d\d$/).map((t) => t.props.children);
  const PATCH = `PATCH /scheduling/session-types/${id(7)}`;
  beforeEach(() => { mockDrawn.length = 0; });

  it('hours of 60 and a session of 90: told why, the next tap opens the hours, one "+" mends it, and Calendar knows it though no read works after', async () => {
    await open([HOUR], [LONG]);
    expect(said()).toEqual([NONE, NOT_YET, SET, ADD, SHORT]);
    expect(screen.getByTestId('calendar-step-hours').props.accessibilityLabel).toBe(`Set your weekly hours, ${SHORT}`);
    expect(screen.getByTestId('calendar-step-types').props.accessibilityLabel).toMatch(/, done$/);
    await fireEvent.press(screen.getByRole('button', { name: SET }));
    await waitFor(() => expect(clocks()).toEqual(['09:00', '10:00']));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save availability' })).toBeEnabled());
    await fireEvent.press(screen.getByLabelText('End time plus 30 minutes'));
    server[ROUTE.setHours] = [{ ...HOUR, id: id(15), end_minute: 630 }];
    server[ROUTE.hours] = server[ROUTE.types] = 500;
    await fireEvent.press(screen.getByRole('button', { name: 'Save availability' }));
    await screen.findByText('Saved.');
    await moment();
    expect([clocks(), !!screen.queryByRole('button', { name: 'Retry' })]).toEqual([['09:00', '10:30'], false]);
    mockDrawn.length = 0;
    await backHome();
    expect([said(), mockDrawn]).toEqual([[LANDS], []]);
  });

  it.each(['fails', 'hangs'])('hours of 60, a session of 90, and a second type of 30 on a poor line, the read after the save %s: bookable at once, both types on their page', async (line) => {
    await open([HOUR], [LONG]);
    await toTypes();
    server[ROUTE.addType] = CALL;
    server[ROUTE.types] = line === 'fails' ? 500 : later([LONG, CALL]).held;
    await make();
    await waitFor(() => expect(!!screen.queryByTestId(`coach-type-${CALL.id}`)).toBe(true));
    expect(!!screen.queryByTestId(`coach-type-${LONG.id}`)).toBe(true);
    mockDrawn.length = 0;
    await backHome();
    expect([said(), mockDrawn]).toEqual([[LANDS], []]);
  });

  it.each<[string, () => void]>([['a refusal', () => { server[ROUTE.addType] = 400; }], ['an error', () => { server[ROUTE.addType] = 500; }], ['no signal', () => { signal = false; }]])(
    'the save of a type meets %s: it is in no list, the coach is told, and the steps stay', async (_how, set) => {
      await open([HOUR], [LONG]);
      await toTypes();
      set();
      await make();
      await screen.findByTestId('coach-type-error');
      expect(qc.getQueryData<{ id: string }[]>(['scheduling', 'sessionTypes', id(1), 'all'])!.map((t) => t.id)).toEqual([LONG.id]);
      signal = true;
      await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
      await backHome();
      await quiet();
      expect(said()).toEqual([NONE, NOT_YET, SET, ADD, SHORT]);
    });

  it('the server saves another length than the one asked for: Calendar goes by the saved one', async () => {
    await open([HOUR], []);
    expect(said()).toEqual([NONE, NOT_YET, ADD]);
    await toTypes();
    server[ROUTE.addType] = { ...CALL, duration_minutes: 75 };
    server[ROUTE.types] = 500;
    await make();
    await screen.findByText(/^75 minutes\./);
    await backHome();
    expect(said()).toEqual([NONE, NOT_YET, SET, ADD, SHORT]);
  });

  it('the new type is archived while its list is still read: the late answer to the older read does not bring it back', async () => {
    await open([HOUR], []);
    await toTypes();
    const [old, fresh] = [later([CALL]), later([{ ...CALL, archived_at: '2026-12-25T12:00:00.000Z' }])];
    server[ROUTE.addType] = CALL;
    server[ROUTE.types] = old.held;
    await make();
    await waitFor(() => expect(!!screen.queryByTestId(`coach-type-archive-${CALL.id}`)).toBe(true));
    server[PATCH] = { ...CALL, archived_at: '2026-12-25T12:00:00.000Z' };
    server[ROUTE.types] = fresh.held;
    await fireEvent.press(screen.getByTestId(`coach-type-archive-${CALL.id}`));
    await screen.findByText(/\(archived\)/);
    await old.go();
    await backHome();
    expect(said()).toEqual([NONE, NOT_YET, ADD]);
    await fresh.go();
    expect(said()).toEqual([NONE, NOT_YET, ADD]);
  });

  it('kept from before and today\u2019s reads fail; then a type is made: the hours of before still say nothing', async () => {
    const before = { updatedAt: Date.now() - 3_600_000 };
    qc.setQueryData(['scheduling', 'availability', id(1)], [HOUR], before);
    qc.setQueryData(['scheduling', 'sessionTypes', id(1), 'all'], [LONG], before);
    await open(500, 500);
    expect(said()).toEqual([NONE]);
    await act(async () => { ref.navigate('CoachAppointmentTypes', { coachId: id(1) }); });
    await screen.findByTestId('coach-types-add');
    server[ROUTE.addType] = CALL;
    await make();
    await waitFor(() => expect(!!screen.queryByTestId(`coach-type-${CALL.id}`)).toBe(true));
    await backHome();
    await quiet();
    expect([said(), mockDrawn]).toEqual([[NONE], []]);
  });

  it.each(['hours', 'types'])('a coach who can be booked never sees the steps, not for one draw: nothing kept, short hours kept, or no type kept; the %s answer last', async (last) => {
    const own = { ...HOUR, session_type_id: CALL.id };
    for (const [kept, windows] of [[null, [HOUR]], [[[HOUR], [LONG]], [HOUR]], [[[], []], [HOUR]], [[[own], []], [own]]] as [unknown[][] | null, unknown[]][]) {
      mockDrawn.length = 0;
      if (kept) {
        qc.setQueryData(['scheduling', 'availability', id(1)], kept[0], { updatedAt: Date.now() - 3_600_000 });
        qc.setQueryData(['scheduling', 'sessionTypes', id(1), 'all'], kept[1], { updatedAt: Date.now() - 3_600_000 });
      }
      const [h, t] = [later(windows), later([LONG, CALL])];
      await calendar(h.held, t.held);
      await waitFor(() => expect(sent).toContain(ROUTE.types));
      await moment();
      for (const x of last === 'hours' ? [t, h] : [h, t]) await x.go();
      await quiet();
      expect([said(), mockDrawn]).toEqual([[LANDS], []]);
      await act(async () => { ref.navigate('CoachHours'); });
      await quiet();
      await backHome();
      expect([said(), mockDrawn]).toEqual([[LANDS], []]);
      await cleanup(); qc.clear(); sent = [];
    }
  });

  it('F1: hours added while Save is on its way: the page does not say "Saved." over hours that were not sent', async () => {
    await open([HOUR], [LONG]);
    await fireEvent.press(screen.getByRole('button', { name: SET }));
    await waitFor(() => expect(clocks()).toEqual(['09:00', '10:00']));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save availability' })).toBeEnabled());
    await fireEvent.press(screen.getByLabelText('End time plus 30 minutes'));
    const saved = later([{ ...HOUR, id: id(15), end_minute: 630 }]);
    server[ROUTE.setHours] = saved.held;
    server[ROUTE.hours] = [{ ...HOUR, id: id(15), end_minute: 630 }];
    await fireEvent.press(screen.getByRole('button', { name: 'Save availability' }));
    await screen.findByText('Saving...');
    await fireEvent.press(screen.getAllByText('Add window')[2]);
    await saved.go();
    await quiet();
    const [here, says] = [clocks(), !!screen.queryByText('Saved.')];
    const kept = qc.getQueryData<unknown[]>(['scheduling', 'availability', id(1)])!.length;
    expect({ onThePage: here.length / 2, onTheServer: kept, says }).toEqual({ onThePage: 2, onTheServer: 1, says: false });
  });

  it.each(['CoachHours', 'CoachAppointmentTypes', 'CoachAvailabilityEditor'])('F2: an answer that is no list: Calendar says nothing, and the page %s stands too', async (door) => {
    await open('<html>Sign in</html>', '<html>Sign in</html>');
    expect(said()).toEqual([NONE]);
    await act(async () => { ref.navigate(door, { coachId: id(1) }); });
    await quiet();
    expect(ref.getCurrentRoute()?.name).toBe(door);
  });
});
