/**
 * @jest-environment ./src/__tests__/helpers/profileDateZones.cjs
 *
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


/** LS lens, SMALL-TRUTHS-5-M: the day of a payout on the real Home pages and on Money, around the coach's own midnight. */
import { coachHomeSources } from '../screens/coach/command-center/coachHomeSources';
import { payoutWords } from '../screens/coach/command-center/coachHomeCopy';
const setZone = (globalThis as unknown as { setZone: (zone: string) => void }).setZone;
afterEach(() => { jest.useRealTimers(); setZone('UTC'); });
const PAYOUTS = 'GET /coach/connect/payouts';
const po = (over: object = {}) => ({ id: 'po', amount: 94.8, currency: 'usd', status: 'in_transit', arrival_date: '2026-12-31T00:00:00.000Z', created_at: '2026-12-28T00:00:00.000Z', description: null, ...over });
const OVERVIEW = { roster_size: 3, active_today: 1, check_in_rate_7day: 0.5, at_risk_count: 0, open_alerts: 0, unread_messages: 0, win_streak_count: 0 };
const clock = (y: number, m: number, d: number, h: number, min: number) => {
  const now = new Date(y, m, d, h, min);
  jest.useFakeTimers({ now, doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance', 'hrtime', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
};
describe.each(['Pacific/Honolulu', 'America/Los_Angeles', 'America/New_York', 'Europe/London', 'Pacific/Auckland'])('LS lens: %s', (zone) => {
  it.each<[string, [number, number, number, number, number], string]>([
    ['ten minutes before the last day of the year', [2026, 11, 30, 23, 50], 'lands tomorrow'],
    ['ten minutes into the last day of the year', [2026, 11, 31, 0, 10], 'lands today'],
    ['ten minutes before the year ends', [2026, 11, 31, 23, 50], 'lands today'],
  ])('D1: Home, %s', async (_when, now, line) => {
    setZone(zone);
    clock(...now);
    server = { [ROUTE.overview]: OVERVIEW, [PAYOUTS]: [po()] };
    await draw(() => <OverviewScreen {...({ sources: coachHomeSources } as object)} />);
    expect(await screen.findByText(line)).toBeTruthy();
  });
  it('D2: Money: a payout on Jan 1, one with a time of day, and the charges beside them, which keep the day of the phone', async () => {
    setZone(zone);
    clock(2026, 11, 31, 12, 0);
    const moment = new Date(2026, 11, 29, 9, 30).toISOString();
    server = { [PAYOUTS]: [po({ arrival_date: '2027-01-01T00:00:00.000Z' }), po({ id: 'b', amount: 12, status: 'paid', arrival_date: moment })], [ROUTE.connect]: { account_id: 'acct_1', state: 'active', charges_enabled: true, payouts_enabled: true } };
    await draw(() => <MoneyScreen />);
    expect(await screen.findByText('Expected in your bank on Jan 1')).toBeTruthy();
    expect(screen.getByLabelText('$12.00, In your bank, Dec 29')).toBeTruthy();
  });
});
it('D3: the days on which the clocks change, and zones where the change is at midnight', () => {
  const say = (arrivalDate: string, now: Date) => payoutWords({ id: 'po', amountCents: 1, currency: 'usd', status: 'in_transit', rawStatus: 'in_transit', arrivalDate, failureMessage: null } as never, now);
  const out: string[] = [];
  for (const [zone, y, m, d] of [['America/Los_Angeles', 2026, 2, 8], ['America/Los_Angeles', 2026, 10, 1], ['Europe/London', 2026, 2, 29], ['Pacific/Auckland', 2026, 3, 5], ['Pacific/Auckland', 2026, 8, 27], ['America/Santiago', 2026, 8, 6], ['Africa/Cairo', 2026, 3, 24], ['Pacific/Kiritimati', 2026, 0, 1], ['Pacific/Pago_Pago', 2026, 0, 1]] as const) {
    setZone(zone);
    const day = new Date(Date.UTC(y, m, d)).toISOString();
    out.push([say(day, new Date(y, m, d - 1, 23, 59)), say(day, new Date(y, m, d, 12)), say(day, new Date(y, m, d, 23, 59)), say(day, new Date(y, m, d - 2, 12)).startsWith(`lands ${new Date(y, m, d, 12).toLocaleDateString('en-US', { weekday: 'long' })}`)].join('|'));
  }
  expect([...new Set(out)]).toEqual(['lands tomorrow|lands today|lands today|true']);
});
