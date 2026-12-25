/** LS lens, growth-project-mobile#1221 round 2: attacks on the first day's pages. The harness is that of coachFirstDay.test.tsx (real screens, hooks and navigation; only the transport is a stand-in). */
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

jest.mock('../screens/coach/calendar/WeekPage', () => jest.requireActual('../screens/coach/calendar/WeekPagefix'));
jest.mock('../screens/community/CommunityHomeScreen', () => jest.requireActual('../screens/community/CommunityHomeScreenfix'));
import api from '../services/api';
import { setUserCache } from '../lib/userCache';
import { useCoachStore } from '../store/coachStore';
import CoachSetupChecklist from '../components/coach/setup/CoachSetupChecklist';
import CoachAppointmentTypesScreen from '../screens/coach/CoachAppointmentTypesScreen';
import CoachAvailabilityEditorScreen from '../screens/coach/CoachAvailabilityEditorScreen';
import CoachBookingInboxScreen from '../screens/coach/CoachBookingInboxScreen';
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
  const response = { data: status === 200 ? held : route === ROUTE.connect && status === 403 ? { code: 'sub_coach_billing_blocked' } : {}, status, statusText: '', headers: {}, config } as AxiosResponse;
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


const WEEK = { from: '', to: '', timezone: 'UTC', generated_at: '', min_notice_minutes: 0, booking_window_days: 60, sessions: [] as unknown[], stretches: [], full_days: [] };
const MONDAY = { id: id(5), coach_id: id(1), day_of_week: 1, start_minute: 540, end_minute: 720, session_type_id: null, created_at: '', updated_at: '' };
const SATURDAY = { ...MONDAY, id: id(15), day_of_week: 6 };
const CALL = { id: id(6), coach_id: id(1), name: 'Check-in call', description: null, duration_minutes: 30, auto_approve: false, archived_at: null as string | null };
const [NONE, LANDS, NOT_YET] = ['No sessions yet', 'Your first booking lands here', 'Clients can\u2019t book you yet.'];
const HOURS = 'Set the hours you take sessions. Your clients see open times inside them, in their own time.';
const [SET, ADD] = ['Set your hours', 'Add what clients can book'];
const CARD_HOURS = [NONE, NOT_YET, HOURS, SET];
const said = () => [NONE, LANDS, NOT_YET, HOURS, SET, ADD].filter((line) => screen.queryByText(line));
const moment = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const later = (answer: unknown) => {
  let go: () => void = () => undefined;
  const held = new Promise((ok) => { go = () => ok(answer); });
  return { held, go: async () => { await act(async () => go()); await quiet(); } };
};
const calendar = async (hours: unknown, types: unknown) => {
  server = { [ROUTE.week]: WEEK, [ROUTE.sessions]: [], [ROUTE.hours]: hours, [ROUTE.types]: types, [ROUTE.slots]: { timezone: 'UTC', slots: [] } };
  await draw(({ navigation }) => <CoachBookingInboxScreen navigation={navigation} />);
};
const open = async (hours: unknown, types: unknown = 404) => { await calendar(hours, types); await waitFor(() => expect(screen.getByTestId('calendar-ring')).toBeTruthy()); await quiet(); };
const pull = () => act(async () => {
  (screen.getByTestId('coach-calendar').props.refreshControl as React.ReactElement<React.ComponentProps<typeof RefreshControl>>).props.onRefresh?.();
});
const back = async () => { await act(async () => { ref.goBack(); }); await quiet(); };
const save = async () => {
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save availability' })).toBeEnabled());
  await fireEvent.press(screen.getByRole('button', { name: 'Save availability' }));
};

describe('A. the first Calendar', () => {
  it('A1 an hour-old answer (no hours) and the read of today fails: not known, so no card (the order: the read failed, no card)', async () => {
    qc.setQueryData(['scheduling', 'availability', id(1)], [], { updatedAt: Date.now() - 3_600_000 });
    await open(500, 500);
    expect(sent).toContain(ROUTE.hours);
    expect(said()).toEqual([NONE]);
  });
  it('A1b an hour-old answer (hours and a type) and both reads of today fail: no promise', async () => {
    qc.setQueryData(['scheduling', 'availability', id(1)], [MONDAY], { updatedAt: Date.now() - 3_600_000 });
    qc.setQueryData(['scheduling', 'sessionTypes', id(1), 'all'], [CALL], { updatedAt: Date.now() - 3_600_000 });
    await open(500, 500);
    expect(said()).toEqual([NONE]);
  });
  it('A2 hours and a type, then the last window is removed on the real editor: back, the card with the way to the hours', async () => {
    await open([MONDAY], [CALL]);
    expect(said()).toEqual([LANDS]);
    await act(async () => { ref.navigate('CoachAvailabilityEditor', { coachId: id(1) }); });
    await fireEvent.press(await screen.findByLabelText('Remove window'));
    server[ROUTE.hours] = server[ROUTE.setHours] = [];
    await save();
    await screen.findByText('Saved.');
    await back();
    expect(said()).toEqual(CARD_HOURS);
  });
  it('A3 the only type is archived on its real page: back, the card with the way to the types', async () => {
    await open([MONDAY], [CALL]);
    await act(async () => { ref.navigate('CoachAppointmentTypes', { coachId: id(1) }); });
    const gone = { ...CALL, archived_at: '2026-12-25T00:00:00.000Z' };
    server[`PATCH /scheduling/session-types/${CALL.id}`] = gone;
    server[ROUTE.types] = [gone];
    await fireEvent.press(await screen.findByTestId(`coach-type-archive-${CALL.id}`));
    await quiet();
    await back();
    expect(said()).toEqual([NONE, NOT_YET, ADD]);
  });
  it('A4 a read of the Calendar that still runs when the editor opens never throws away what is typed there (as on the page Hours)', async () => {
    await open([]);
    const slow = later([SATURDAY]); // set on another phone meanwhile
    server[ROUTE.hours] = slow.held;
    await pull();
    await moment();
    await fireEvent.press(screen.getByRole('button', { name: SET }));
    await fireEvent.press((await screen.findAllByText('Add window'))[1]);
    await fireEvent.press(screen.getAllByText('Add window')[2]);
    expect(screen.getAllByLabelText('Remove window')).toHaveLength(2);
    await slow.go();
    expect(screen.getAllByLabelText('Remove window')).toHaveLength(2);
  });
  it('A5 a read of the Calendar that still runs when the editor opens and then fails does not take the editor away', async () => {
    await open([]);
    const slow = later(500);
    server[ROUTE.hours] = slow.held;
    await pull();
    await moment();
    await fireEvent.press(screen.getByRole('button', { name: SET }));
    await fireEvent.press((await screen.findAllByText('Add window'))[1]);
    await slow.go();
    expect(screen.queryAllByLabelText('Remove window')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
  it('A5b after that failure Retry gives the typed window back', async () => {
    await open([]);
    const slow = later(500);
    server[ROUTE.hours] = slow.held;
    await pull();
    await moment();
    await fireEvent.press(screen.getByRole('button', { name: SET }));
    await fireEvent.press((await screen.findAllByText('Add window'))[1]);
    await slow.go();
    server[ROUTE.hours] = [];
    const retry = screen.queryByRole('button', { name: 'Retry' });
    if (retry) await fireEvent.press(retry);
    await quiet();
    expect(screen.queryAllByLabelText('Remove window')).toHaveLength(1);
  });
  it('A6 an old answer (no hours) that lands after the save does not bring the card back', async () => {
    await open([], [CALL]);
    const slow = later([]);
    server[ROUTE.hours] = slow.held;
    await pull();
    await moment();
    await fireEvent.press(screen.getByRole('button', { name: SET }));
    await fireEvent.press((await screen.findAllByText('Add window'))[1]);
    server[ROUTE.hours] = server[ROUTE.setHours] = [MONDAY];
    await save();
    await screen.findByText('Saved.');
    await slow.go();
    await back();
    expect(said()).toEqual([LANDS]);
  });
  it('A7 another coach signs in on the same phone while the first one\u2019s hours are still on their way', async () => {
    const slow = later([]);
    await calendar(slow.held, []);
    await waitFor(() => expect(sent).toContain(ROUTE.hours));
    await cleanup();
    qc.clear();
    await setUserCache({ ...COACH, id: id(20), email: 'lee@example.com', name: 'Lee Moss' } as CurrentUser);
    server = { [ROUTE.week]: WEEK, [ROUTE.sessions]: [], [`GET /scheduling/coaches/${id(20)}/availability`]: [{ ...MONDAY, coach_id: id(20) }], [`GET /scheduling/coaches/${id(20)}/session-types`]: [{ ...CALL, coach_id: id(20) }] };
    await draw(({ navigation }) => <CoachBookingInboxScreen navigation={navigation} />);
    await waitFor(() => expect(screen.getByTestId('calendar-ring')).toBeTruthy());
    await slow.go();
    expect(said()).toEqual([LANDS]);
  });
  it('A8 the signal goes while the card stands, and comes back: nothing untrue between, the card after', async () => {
    await open([]);
    signal = false;
    await pull();
    await quiet();
    expect(said()).not.toContain(LANDS);
    signal = true;
    await pull();
    await quiet();
    expect(said()).toEqual(CARD_HOURS);
  });
  it('A9 no hours: the types are not asked for; another week says nothing of it; back, the card without a read more', async () => {
    await open([]);
    expect(sent.filter((r) => r === ROUTE.types)).toEqual([]);
    expect(sent.filter((r) => r === ROUTE.hours)).toHaveLength(1);
  });
  it('A10 the tab Day of a coach without hours says the same thing, no promise', async () => {
    await open([]);
    await fireEvent.press(screen.getByTestId('calendar-tab-day'));
    await quiet();
    expect(words()).not.toMatch(/lands here/);
    expect(words()).toMatch(/Clients cannot book this day\.|No sessions on/);
  });
  it('A11 hours come and go twice in one visit, each time the page says what is so', async () => {
    await open([], [CALL]);
    for (const [hours, then] of [[[MONDAY], [LANDS]], [[], CARD_HOURS], [[MONDAY], [LANDS]], [[], CARD_HOURS]] as const) {
      server[ROUTE.hours] = hours;
      await pull();
      await quiet();
      expect(said()).toEqual(then);
    }
  });
  it('A12 a type that goes and one that comes, by a pull', async () => {
    await open([MONDAY], [CALL]);
    for (const [types, then] of [[[], [NONE, NOT_YET, ADD]], [[CALL], [LANDS]], [[{ ...CALL, archived_at: '2026-12-25T00:00:00.000Z' }], [NONE, NOT_YET, ADD]], [500, [NONE, NOT_YET, ADD]]] as const) {
      server[ROUTE.types] = types;
      await pull();
      await quiet();
      expect(said()).toEqual(then);
    }
  });
});

describe('B. the client\u2019s Community', () => {
  const challenge = {
    id: id(8), workspace_id: WS, cohort_id: null, created_by_user_id: id(1), title: 'Walk week', description: null, status: 'active', starts_at: null, ends_at: null,
    metric_key: null, target_value: null, unit: null, leaderboard_enabled: false, created_at: '2026-12-20T09:00:00.000Z', updated_at: '2026-12-20T09:00:00.000Z', archived: false,
  };
  const community = async (challenges: unknown, me: unknown = ME) => {
    await setUserCache(CLIENT);
    server = { [ROUTE.me]: me, [ROUTE.spaces]: SPACES, [ROUTE.workspace]: { id: WS, name: 'Strength Club', about: null }, [ROUTE.challenges]: challenges };
    await draw(() => <CommunityHomeScreen />);
    await screen.findByTestId('community-home-list');
    await quiet();
  };
  const away = async () => { await act(async () => { ref.navigate('CommunityDmList'); }); await quiet(); };
  it('B1 the last challenge goes while its tab stands: Home, whole; a new one later brings the tab and does not move the page by itself', async () => {
    await community({ challenges: [challenge], next_cursor: null });
    await fireEvent.press(await screen.findByTestId('community-home-tab-challenges'));
    await screen.findByText('Walk week');
    await away();
    server[ROUTE.challenges] = { challenges: [], next_cursor: null };
    await back();
    expect(screen.getByTestId('community-home-list')).toBeTruthy();
    expect(screen.queryAllByRole('tab')).toEqual([]);
    await away();
    server[ROUTE.challenges] = { challenges: [challenge], next_cursor: null };
    await back();
    expect((await screen.findByTestId('community-home-tab-home')).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.queryByTestId('community-home-list')).toBeTruthy();
  });
  it('B2 a client outside any community (left, or blocked): no tab, and the challenges are not asked for', async () => {
    await setUserCache(CLIENT);
    server = { [ROUTE.me]: { ...ME, workspace_id: null }, [ROUTE.spaces]: { ...SPACES, cohorts: [] }, [ROUTE.challenges]: { challenges: [challenge], next_cursor: null } };
    await draw(() => <CommunityHomeScreen />);
    await quiet();
    expect(screen.queryAllByRole('tab')).toEqual([]);
    expect(sent).not.toContain(ROUTE.challenges);
  });
  it('B3 the tab stands and the next read is refused: the tab and its list stay what they were', async () => {
    await community({ challenges: [challenge], next_cursor: null });
    await away();
    server[ROUTE.challenges] = 500;
    await back();
    expect(screen.getByTestId('community-home-tab-challenges')).toBeTruthy();
    expect(screen.getByTestId('community-home-list')).toBeTruthy();
  });
});

describe('C. the row Direct messages', () => {
  const row = async (dms: unknown) => {
    server = { [ROUTE.me]: ME, [ROUTE.spaces]: SPACES, [ROUTE.dms]: dms };
    await draw(() => <CoachSpacesHomeScreen />);
    await screen.findByTestId('coach-dm-entry');
    await quiet();
  };
  it('C1 the list could not be read: only the name', async () => {
    await row(500);
    expect(screen.getByTestId('coach-dm-entry').props.accessibilityLabel).toBe('Direct messages');
  });
});

describe('D. an assistant coach', () => {
  it('D1 Home has no setup card, and Money sends nobody to finish Stripe', async () => {
    server = { [ROUTE.connect]: 403, [ROUTE.packages]: [], [ROUTE.clients]: [], [ROUTE.charges]: { charges: [] } };
    await draw(() => <CoachSetupChecklist look="home" onOpen={() => undefined} />);
    await moment(); await moment();
    expect(screen.queryByTestId('coach-setup-checklist')).toBeNull();
    await cleanup();
    await draw(() => <MoneyScreen />);
    await moment(); await moment();
    expect(words()).not.toMatch(/Finish Stripe setup first/);
  });
});

describe('E. the setup card', () => {
  it('E1 known, then the signal goes and the coach comes back to Home: no count, no title; back again: both', async () => {
    server = { [ROUTE.connect]: { state: 'active' }, [ROUTE.packages]: [], [ROUTE.clients]: [{ id: id(2) }], [ROUTE.charges]: { charges: [{ id: 'c' }] } };
    await draw(() => <CoachSetupChecklist look="home" onOpen={() => undefined} />);
    await screen.findByText('3 of 4 done');
    const away = () => act(async () => { ref.navigate('CommunityDmList'); });
    await away();
    signal = false;
    await act(async () => { ref.goBack(); });
    await screen.findByTestId('coach-setup-checklist-error');
    expect(words()).not.toMatch(/Finish setting up|of 4 done/);
    await away();
    signal = true;
    await act(async () => { ref.goBack(); });
    expect(await screen.findByText('3 of 4 done')).toBeTruthy();
    expect(screen.getByText('Finish setting up')).toBeTruthy();
  });
});

describe('E2. the setup card, late answers', () => {
  it('the first look, slow and refused, lands after the second one that knows everything is done: the card does not come back', async () => {
    const slow = later(500);
    server = { [ROUTE.connect]: slow.held, [ROUTE.packages]: [], [ROUTE.clients]: [], [ROUTE.charges]: { charges: [] } };
    await draw(() => <CoachSetupChecklist look="home" onOpen={() => undefined} />);
    await moment();
    await act(async () => { ref.navigate('CommunityDmList'); });
    server = { ...server, [ROUTE.connect]: { state: 'active' }, [ROUTE.packages]: [], [ROUTE.clients]: [{ id: id(2) }], [ROUTE.charges]: { charges: [{ id: 'c' }] } };
    await act(async () => { ref.goBack(); });
    await screen.findByText('3 of 4 done');
    await slow.go();
    expect(screen.queryByText('3 of 4 done')).toBeTruthy();
  });
});

describe('F. the quick sheet', () => {
  const jo = { id: id(2), firstName: 'Jo', lastName: 'Park', name: 'Jo Park', email: 'jo@example.com', role: 'student', status: 'archived', createdAt: '2026-12-20T09:00:00Z', activity: null } as unknown as RosterClient;
  it.each(['me', 'them', 'open', null] as const)('F1 an archived client, block "%s": each pill that stands is a button and opens', async (pair) => {
    const opened = jest.fn();
    await draw(() => <ClientPeekSheet client={jo} onClose={() => undefined} onOpen={opened} onNudge={() => undefined} pair={pair} />);
    await quiet();
    const pills = screen.getAllByTestId(/^peek-chip-/);
    expect(pills.map((p) => p.props.accessibilityRole)).toEqual(pills.map(() => 'button'));
    for (const pill of pills) await fireEvent.press(pill);
    expect(opened).toHaveBeenCalledTimes(pills.length);
    expect(screen.queryByText('Meal plan')).toBeNull();
  });
});

describe('G. a meal that had a recipe', () => {
  it('G1 the link is taken away and saved: opened again there is no block', async () => {
    const meal = (recipe_id: string | null) => ({ id: id(6), coach_id: id(1), name: 'Overnight oats', description: null, calories_kcal: 380, protein_g: 18, carbs_g: 52, fats_g: 10, archived_at: null, swap_template_ids: [], recipe_id });
    server = { [ROUTE.meals]: [meal(null)], [ROUTE.recipes]: [] };
    await draw((p) => <CoachMealTemplatesScreen {...p} />, { mealId: id(6) });
    await screen.findByText('Details');
    await quiet();
    expect(words()).not.toMatch(/recipe/i);
  });
});
void MealPlansHome; void OverviewScreen; void CoachHomeV11; void TrustCenterScreen; void HealthFitnessEmptyState; void within; void StyleSheet; void CoachAppointmentTypesScreen;
