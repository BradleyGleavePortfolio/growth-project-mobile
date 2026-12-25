// Review of growth-project-mobile#1234, LS lens, point 2: the ring over one and two midnights. The page, the ring and their
// hooks are the real ones; the server is the stand-in and has a clock of its own.
import React from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import HabitsScreen from '../../HabitsScreen';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import { featureFlags } from '../../../../config/featureFlags';
import { colors, lightTokens } from '../../../../theme/tokens';
import { plusDays } from '../ring/ringModel';

const mockGetAll = jest.fn();
const mockGet = jest.fn();
const mockGetLogs = jest.fn();
let mockToday = '2026-10-14';
const mockLog = jest.fn();
const mockCreate = jest.fn();
const mockNavigate = jest.fn();
const mockSetOptions = jest.fn();
// One navigation object, as React Navigation gives; setOptions also feeds the Host's header slot below.
let mockHeader: ((o: { headerRight?: () => React.ReactNode }) => void) | undefined;
const mockNav = { navigate: (...a: unknown[]) => mockNavigate(...a), setOptions: (o: object) => { mockSetOptions(o); mockHeader?.(o); } };
const mockRing = jest.fn();
let mockCoachless = false;
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a) },
  habitsApi: {
    getAll: () => mockGetAll(),
    getLogs: (date: string) => mockGetLogs(date),
    create: (body: unknown) => mockCreate(body),
    logHabit: (id: string, body: unknown) => mockLog(id, body),
    delete: jest.fn(),
  },
  checkInsApi: { list: jest.fn(async () => ({ data: [] })), save: jest.fn() },
}));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', coach_id: 'c1' }) }));
jest.mock('../../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => mockCoachless }));
jest.mock('../../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'c1', name: 'Sam Rivera', timezone: null }] }) }));
jest.mock('../../../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, status: 'active', confirmedActive: true, refreshEntitlement: jest.fn() }),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNav,
  useFocusEffect: jest.fn(),
  NavigationContext: require('react').createContext(undefined), // HabitsScreen's Roman lock test (useClientNeedsCoach) reads it
}));
jest.mock('../../../../config/featureFlags', () => ({ featureFlags: { habitsRing: true, romanCompetencePill: false } }));
jest.mock('../../../../utils/date', () => ({ ...jest.requireActual('../../../../utils/date'), getTodayString: () => mockToday }));
jest.mock('../../../../components/roman/CompetencePill', () => () => null);
jest.mock('../../../../ui/haptics/haptics.service', () => {
  const fns: Record<string | symbol, jest.Mock> = {};
  return { HapticService: new Proxy(fns, { get: (t, k) => (t[k] ??= jest.fn()) }), setHapticsEnabled: jest.fn() };
});
jest.mock('../../../../theme/ThemeProvider', () => {
  const tokens = require('../../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', colors: tokens.colors, semanticColors: tokens.lightTokens }) };
});
jest.mock('../../../../ui/charts/StyleCMarks', () => {
  const { createElement } = require('react');
  const { View } = require('react-native');
  return {
    SegmentedRing: (p: { label: string; testID?: string; children?: unknown }) => {
      mockRing(p);
      return createElement(View, { testID: p.testID, accessible: true, accessibilityLabel: p.label }, p.children);
    },
  };
});

const TODAY = '2026-10-14'; // a Wednesday
const log = (date: string) => ({ id: `l-${date}`, habit_id: 'x', user_id: 'u1', date: `${date}T00:00:00.000Z`, completed: true });
const habit = (id: string, name: string, extra: Record<string, unknown>) => ({
  id, user_id: 'u1', name, created_at: '', logs: [], schedule_kind: 'daily', schedule_days: [], run_days: null, best_run_days: null, ...extra,
});
const HABITS = [
  habit('h1', 'Drink 8 glasses of water', { logs: [log(TODAY)], run_days: 12, assigned_by_coach_id: 'c1', week: { planned: 7, done: 3 } }),
  habit('h2', 'Walk 30 minutes', { target_value: 8, best_run_days: 9, assigned_by_coach_id: 'c1', week: { planned: 7, done: 2 } }),
  habit('h3', 'Stretch 10 minutes', { schedule_kind: 'days', schedule_days: [1, 3, 5], logs: [log(TODAY)], run_days: 6, week: { planned: 3, done: 2 } }),
  habit('h4', 'Lights out by 11', { schedule_kind: 'days', schedule_days: [0, 1, 2, 4], week: { planned: 4, done: 2 } }),
  habit('h5', 'Read', { schedule_kind: 'times_per_week', times_per_week: 2, logs: [log('2026-10-12'), log('2026-10-13')], week: { planned: 2, done: 2 } }),
];
const SUMMARY = {
  today: TODAY,
  days: [[4, 4], [4, 3], [3, 2], [3, 0], [3, 0], [2, 0], [0, 0]].map(([planned, done], i) => ({ date: `2026-10-${12 + i}`, planned, done })),
};

function Host() {
  const [right, setRight] = React.useState<(() => React.ReactNode) | undefined>(undefined);
  mockHeader = (o) => { if ('headerRight' in o) setRight(() => o.headerRight); };
  return <>{right?.()}<HabitsScreen /></>;
}
const mount = async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const v = await render(<QueryClientProvider client={qc}><Host /></QueryClientProvider>);
  await waitFor(() => expect(mockGetAll).toHaveBeenCalled());
  return v;
};
const flags = featureFlags as { habitsRing: boolean };
const lastRing = (id: string) => [...mockRing.mock.calls].reverse().find(([p]) => p.testID === id)?.[0];

beforeEach(() => {
  jest.clearAllMocks();
  flags.habitsRing = true;
  mockCoachless = false;
  mockGetAll.mockResolvedValue({ data: HABITS });
  mockGet.mockResolvedValue({ data: SUMMARY });
  // GET /habits/logs?date: that day's ticks among the habits the server holds now.
  mockGetLogs.mockImplementation(async (date: string) => {
    const held = mockGetAll.getMockImplementation();
    const { data } = held ? await held() : { data: [] };
    return { data: (data as { id: string; logs: { date: string }[] }[]).flatMap((h) => h.logs.filter((l) => l.date.startsWith(date)).map((l) => ({ ...l, habit_id: h.id }))) };
  });
  mockLog.mockResolvedValue({ data: {} });
  mockCreate.mockResolvedValue({ data: {} });
  mockToday = TODAY;
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
});

let front: (() => void)[] = [];
const { addEventListener } = AppState;
/** The server's own day; and whether the phone has a signal. */
let serverDay = TODAY;
let down = false;
beforeEach(() => {
  [front, serverDay, down] = [[], TODAY, false];
  AppState.addEventListener = ((_what: string, say: () => void) => {
    front.push(say);
    return { remove: () => { front = front.filter((one) => one !== say); } };
  }) as never;
  mockGet.mockImplementation(async () => { if (down) throw new Error('Network Error'); return { data: { ...SUMMARY, today: serverDay } }; });
});
afterEach(() => { AppState.addEventListener = addEventListener; });
/** The phone draws the page anew: its own midnight, or the app in front again (useToday asks for both the same way). */
const drawn = async (day: string) => {
  mockToday = day;
  await act(async () => { front.forEach((say) => say()); });
  await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
};
const THU = '2026-10-15';
const FRI = '2026-10-16';
const ticks = () => mockLog.mock.calls.map(([id, body]) => `${id} ${body.date} ${body.completed}`);
const summaries = () => mockGet.mock.calls.filter(([url]) => url === '/habits/summary').length;
const open = async () => {
  const v = await mount();
  await waitFor(() => expect(v.getByLabelText('Today, 2 of 3 habits done')).toBeTruthy());
  return v;
};

it('open at midnight on a phone whose clock is a second ahead: in the morning the first tap ticks the morning', async () => {
  const v = await open();
  await drawn(THU); // the phone's midnight; on the server it is still 23:59:59
  serverDay = THU;
  await drawn(THU); // 7:00, the app comes to the front again
  await fireEvent.press(v.getByTestId('habits-ring-tile-h1'));
  expect(ticks()).toEqual([`h1 ${THU} true`]);
});

it('two midnights with the app never closed: each morning is its own, and each day asks once', async () => {
  const v = await open();
  const before = summaries();
  for (const day of [THU, FRI]) {
    serverDay = day;
    await drawn(day);
    expect(v.getByTestId('habits-ring-tile-h1').props.accessibilityState).toMatchObject({ checked: false });
    await fireEvent.press(v.getByTestId('habits-ring-tile-h1'));
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  }
  expect(ticks()).toEqual([`h1 ${THU} true`, `h1 ${FRI} true`]);
  mockGet.mockClear();
  for (let i = 0; i < 10; i += 1) await drawn(FRI);
  expect(summaries()).toBe(0); // ten returns on the same day ask nothing
  expect(before).toBe(1);
});

it('no signal over night: the tap is for the morning, and the list is not lost', async () => {
  const v = await open();
  down = true;
  await drawn(THU);
  expect(v.getByTestId('habits-ring-tile-h1').props.accessibilityState).toMatchObject({ checked: false });
  await fireEvent.press(v.getByTestId('habits-ring-tile-h1'));
  expect(ticks()).toEqual([`h1 ${THU} true`]);
});

it("yesterday's answer that comes after midnight does not bring yesterday back", async () => {
  const v = await open();
  let late!: () => void;
  mockGet.mockImplementationOnce(() => new Promise((done) => { late = () => done({ data: { ...SUMMARY, today: TODAY } }); }));
  const lists = v.root!.queryAll((n) => n.props.refreshControl != null);
  await act(async () => { lists[0].props.refreshControl.props.onRefresh(); });
  serverDay = THU;
  await drawn(THU);
  await act(async () => { late(); await new Promise((r) => setTimeout(r, 10)); });
  await fireEvent.press(v.getByTestId('habits-ring-tile-h1'));
  expect(ticks()).toEqual([`h1 ${THU} true`]);
});

it('a tick of Wednesday that fails after midnight does not take the tick of Thursday', async () => {
  const v = await open();
  let fail!: () => void;
  mockLog.mockImplementationOnce(() => new Promise((_done, no) => { fail = () => no(new Error('Network Error')); }));
  await fireEvent.press(v.getByTestId('habits-ring-tile-h2'));
  serverDay = THU;
  await drawn(THU);
  await fireEvent.press(v.getByTestId('habits-ring-tile-h2'));
  await act(async () => { fail(); await new Promise((r) => setTimeout(r, 10)); });
  expect(ticks()).toEqual([`h2 ${TODAY} true`, `h2 ${THU} true`]);
  expect(v.queryByTestId('habits-ring-unsaved')).toBeNull();
});
