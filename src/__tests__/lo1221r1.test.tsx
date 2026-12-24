/**
 * LO round 1 on growth-project-mobile#1221: the first day of a coach, attacked. The harness is the one of
 * coachFirstDay.test.tsx: real pages, reads and stores, only the transport under services/api is a stand-in.
 */
import React from 'react';
import { RefreshControl, Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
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
import CoachBookingInboxScreen from '../screens/coach/CoachBookingInboxScreen';
import CoachAvailabilityEditorScreen from '../screens/coach/CoachAvailabilityEditorScreen';
import CoachHomeV11 from '../screens/coach/home-v11/CoachHomeV11';
import CommunityHomeScreen from '../screens/community/CommunityHomeScreen';

configure({ asyncUtilTimeout: 5000 });

const id = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const COACH = { id: id(1), email: 'sam@example.com', name: 'Sam Rivera', role: 'coach' } as CurrentUser;
const CLIENT = { id: id(2), email: 'jo@example.com', name: 'Jo Park', role: 'student', coach_id: id(1) } as CurrentUser;
const WS = id(3);
const ROUTE = {
  overview: 'GET /coach/command-center/overview', connect: 'GET /coach/connect/status', packages: 'GET /v1/coach/packages', clients: 'GET /coach/clients',
  charges: 'GET /v1/coach/money/charges', week: 'GET /scheduling/coach/calendar', sessions: 'GET /scheduling/sessions',
  hours: `GET /scheduling/coaches/${id(1)}/availability`, plans: 'GET /coach/daily-meal-plans', meals: 'GET /coach/meal-templates', recipes: 'GET /recipes',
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
  const held = route in server ? server[route] : 404;
  const status = typeof held === 'number' ? held : 200;
  const response = { data: status === 200 ? held : {}, status, statusText: '', headers: {}, config } as AxiosResponse;
  if (status === 200) return response;
  throw new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_REQUEST', config, {}, response);
};

const Stack = createNativeStackNavigator<ParamListBase>();
const ref = createNavigationContainerRef<ParamListBase>();
const DOORS = ['CoachAvailabilityEditor', 'CoachCommunityDmList', 'CommunityDmList'];
let qc: QueryClient;
type PageProps = { navigation: never; route: never };
async function draw(page: (p: PageProps) => React.ReactElement, params?: object) {
  await render(
    <QueryClientProvider client={qc}>
      <NavigationContainer ref={ref}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Page" initialParams={params}>{(p) => page(p as unknown as PageProps)}</Stack.Screen>
          <Stack.Screen name="Editor" component={CoachAvailabilityEditorScreen as never} />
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


const TYPES = `GET /scheduling/coaches/${id(1)}/session-types`;
const SET = `POST /scheduling/coaches/${id(1)}/availability`;
const SLOTS = `GET /scheduling/coaches/${id(1)}/open-slots`;
const WINDOW = { id: id(5), coach_id: id(1), day_of_week: 1, start_minute: 540, end_minute: 720, session_type_id: null, created_at: '', updated_at: '' };
const LANDS = 'Your first booking lands here';
const NOT_YET = 'Clients can\u2019t book you yet.';

describe('point 2: the morning after', () => {
  const go = () => undefined;
  it('two clients checked in last evening and nobody today: Home does not say that two checked in today', async () => {
    // What the server answers at 08:00: active_today is the last 24 hours (command-center.service.ts getOverview),
    // rings.check_ins is since the coach's midnight (coach-home-day.ts checkInRing).
    server = { [ROUTE.overview]: {
      roster_size: 3, active_today: 2, check_in_rate_7day: 0.5, open_alerts: 0, win_streak_count: 0, unread_messages: 0, pending_actions: 0,
      home: { wins: { count: 0, items: [] }, rings: { check_ins: { reviewed: 0, submitted: 0 }, replies: { answered: 0, received: 0 }, reach_outs: { contacted: 0, goal: 0 } } },
    }, [ROUTE.clients]: [] };
    await draw(() => <CoachHomeV11 onOpenNeedsYou={go} onOpenClients={go} onOpenStreaks={go} onOpenMoney={go} onOpenDrafts={go} onOpenNotifications={go} onOpenSettings={go} />);
    await screen.findByTestId('home-tile-active');
    expect(screen.getByTestId('home-ring-check_ins').props.accessibilityLabel).toBe('Check-ins, 0 of 0');
    expect(screen.getByText('Nothing to close yet today.')).toBeTruthy();
    expect(words()).not.toMatch(/2 of 3 checked in today/);
  });
});

describe('point 5: the first Calendar', () => {
  const week = { from: '', to: '', timezone: 'UTC', generated_at: '', min_notice_minutes: 0, booking_window_days: 60, sessions: [], stretches: [], full_days: [] };
  const open = async (more: Record<string, unknown>) => {
    server = { [ROUTE.week]: week, [ROUTE.sessions]: [], ...more };
    await draw(({ navigation }) => <CoachBookingInboxScreen navigation={navigation} />);
    await waitFor(() => expect(screen.getByTestId('calendar-ring').props.accessibilityLabel).toBe('No sessions yet'));
    await quiet();
  };
  it('hours are set, nothing to book: it does not promise a booking (the page Hours says clients cannot book yet)', async () => {
    await open({ [ROUTE.hours]: [WINDOW], [TYPES]: [] });
    expect(screen.queryByText(LANDS)).toBeNull();
  });
  it('the hours could not be read, then they can: a pull down brings the way to the hours', async () => {
    await open({ [ROUTE.hours]: 500 });
    expect(screen.queryByText(NOT_YET)).toBeNull();
    server[ROUTE.hours] = [];
    const pull = (screen.getByTestId('coach-calendar').props.refreshControl as React.ReactElement<React.ComponentProps<typeof RefreshControl>>).props;
    await act(async () => { pull.onRefresh?.(); });
    await quiet();
    expect(screen.getByText(NOT_YET)).toBeTruthy();
  });
  it('hours saved on the real editor: back on the Calendar the card is gone and the first booking may land', async () => {
    await open({ [ROUTE.hours]: [], [SLOTS]: { timezone: 'UTC', slots: [] } });
    expect(screen.getByText(NOT_YET)).toBeTruthy();
    await act(async () => { ref.navigate('Editor', { coachId: id(1) }); });
    await fireEvent.press((await screen.findAllByText('Add window'))[1]);
    server[ROUTE.hours] = [WINDOW];
    server[SET] = [WINDOW];
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save availability' })).toBeEnabled());
    await fireEvent.press(screen.getByRole('button', { name: 'Save availability' }));
    await screen.findByText('Saved.');
    await act(async () => { ref.goBack(); });
    await quiet();
    expect(sent).toContain(SET);
    expect(screen.queryByText(NOT_YET)).toBeNull();
    expect(screen.getByText(LANDS)).toBeTruthy();
  });
  it('no signal at all: nothing is said about hours or bookings', async () => {
    signal = false;
    await draw(({ navigation }) => <CoachBookingInboxScreen navigation={navigation} />);
    await quiet();
    expect(words()).not.toMatch(/Your first booking lands here|book you yet|No sessions/);
  });
});

describe('point 3: the setup card in a lift and out of it', () => {
  const DONE = { [ROUTE.connect]: { state: 'active' }, [ROUTE.packages]: [], [ROUTE.clients]: [{ id: id(2) }], [ROUTE.charges]: { charges: [{ id: 'ch' }] } };
  it('three done and one not known: no title, no count, and Try again ends it', async () => {
    server = { ...DONE, [ROUTE.packages]: 500 };
    await draw(() => <CoachSetupChecklist look="home" onOpen={() => undefined} />);
    await screen.findByTestId('coach-setup-checklist-error');
    expect(words()).not.toMatch(/Finish setting up|of 4 done/);
    server[ROUTE.packages] = [];
    await fireEvent.press(screen.getByText('Try again'));
    expect(await screen.findByText('Finish setting up')).toBeTruthy();
    expect(screen.getByText('3 of 4 done')).toBeTruthy();
    expect(screen.getByTestId('coach-setup-checklist-bar')).toBeTruthy();
  });
});

describe('point 8: the client tab Challenges, while it stands', () => {
  const challenge = {
    id: id(8), workspace_id: WS, cohort_id: null, created_by_user_id: id(1), title: 'Walk week', description: null, status: 'active', starts_at: null, ends_at: null,
    metric_key: null, target_value: null, unit: null, leaderboard_enabled: false, created_at: '2026-12-20T09:00:00.000Z', updated_at: '2026-12-20T09:00:00.000Z', archived: false,
  };
  const open = async () => {
    await setUserCache(CLIENT);
    server = { [ROUTE.me]: ME, [ROUTE.spaces]: SPACES, [ROUTE.workspace]: { id: WS, name: 'Strength Club', about: null }, [ROUTE.challenges]: { challenges: [challenge], next_cursor: null } };
    await draw(() => <CommunityHomeScreen />);
    await fireEvent.press(await screen.findByTestId('community-home-tab-challenges'));
    expect(await screen.findByText('Walk week')).toBeTruthy();
  };
  it('the last one goes while the client looks at the list: Home stands, never a blank page', async () => {
    await open();
    server[ROUTE.challenges] = { challenges: [], next_cursor: null };
    await act(async () => { await qc.refetchQueries({ queryKey: ['community', 'challenges'] }); });
    expect(await screen.findByTestId('community-home-list')).toBeTruthy();
    expect(screen.queryAllByRole('tab')).toEqual([]);
  });
  it('the signal goes: the tab and the list stay', async () => {
    await open();
    signal = false;
    await act(async () => { await qc.refetchQueries({ queryKey: ['community', 'challenges'] }); });
    expect(screen.getByText('Walk week')).toBeTruthy();
    expect(screen.getAllByRole('tab')).toHaveLength(2);
  });
});
