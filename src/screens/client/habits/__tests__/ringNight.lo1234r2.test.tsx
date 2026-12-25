// LO lens, round 2 on growth-project-mobile#1234: the ring over nights, with looks at other days and a server clock that is late.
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
const mockOn: Record<string, (() => void)[]> = { focus: [], blur: [] };
let mockInFront = true;
const mockNav = { isFocused: () => mockInFront, addListener: (what: string, run: () => void) => { mockOn[what].push(run); return () => { mockOn[what] = mockOn[what].filter((one) => one !== run); }; }, navigate: (...a: unknown[]) => mockNavigate(...a), setOptions: (o: object) => { mockSetOptions(o); mockHeader?.(o); } };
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

let front: ((state: string) => void)[] = [];
const { addEventListener } = AppState;
/** The server's own day; and whether the phone has a signal. */
let serverDay = TODAY;
let down = false;
beforeEach(() => {
  [front, serverDay, down] = [[], TODAY, false];
  AppState.addEventListener = ((_what: string, say: (state: string) => void) => {
    front.push(say);
    return { remove: () => { front = front.filter((one) => one !== say); } };
  }) as never;
  mockGet.mockImplementation(async () => { if (down) throw new Error('Network Error'); return { data: { ...SUMMARY, today: serverDay } }; });
});
afterEach(() => { AppState.addEventListener = addEventListener; });
/** The phone draws the page anew: its own midnight, or the app in front again (useToday asks for both the same way). */
const drawn = async (day: string) => {
  mockToday = day;
  await act(async () => { front.forEach((say) => say('active')); });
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


const pickDay = async (v: Awaited<ReturnType<typeof open>>, day: string) => { await fireEvent.press(v.getByTestId(`habits-ring-pick-${day}`)); };
const tapWater = async (v: Awaited<ReturnType<typeof open>>) => {
  await waitFor(() => expect(v.getByTestId('habits-ring-tile-h1')).toBeTruthy());
  await fireEvent.press(v.getByTestId('habits-ring-tile-h1'));
  await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
};
/** Another tab, and back to the ring. */
const tabAndBack = async () => {
  mockInFront = false;
  await act(async () => { mockOn.blur.forEach((run) => run()); });
  mockInFront = true;
  await act(async () => { mockOn.focus.forEach((run) => run()); await new Promise((r) => setTimeout(r, 10)); });
};
beforeEach(() => { mockInFront = true; mockOn.focus = []; mockOn.blur = []; });

it('Tuesday, back to today, and two midnights, the server late at the first: each morning is its own', async () => {
  const v = await open();
  await pickDay(v, '2026-10-13');
  await waitFor(() => expect(v.getByText('Tuesday, October 13')).toBeTruthy());
  await pickDay(v, TODAY);
  await drawn(THU); // midnight, the server a moment behind
  serverDay = THU;
  await drawn(THU);
  await tapWater(v);
  await pickDay(v, '2026-10-13');
  await waitFor(() => expect(v.getByText('Tuesday, October 13')).toBeTruthy());
  await pickDay(v, THU);
  serverDay = FRI;
  await drawn(FRI);
  await tapWater(v);
  expect(ticks()).toEqual([`h1 ${THU} true`, `h1 ${FRI} true`]);
});

it('last week and back with the arrows: the morning is the morning', async () => {
  mockGetAll.mockResolvedValue({ data: HABITS.map((h) => ({ ...h, starts_on: '2026-10-05' })) });
  const v = await open();
  await fireEvent.press(v.getByTestId('habits-ring-previous-week'));
  await waitFor(() => expect(v.getByTestId('habits-ring-next-week')).toBeTruthy());
  await fireEvent.press(v.getByTestId('habits-ring-next-week'));
  await waitFor(() => expect(v.queryByTestId('habits-ring-next-week')).toBeNull());
  serverDay = THU;
  await drawn(THU);
  await tapWater(v);
  expect(ticks()).toEqual([`h1 ${THU} true`]);
});

it('a day picked and left picked stays that day in the morning, with its name over it', async () => {
  const v = await open();
  await pickDay(v, '2026-10-13');
  serverDay = THU;
  await drawn(THU);
  expect(v.getByText('Tuesday, October 13')).toBeTruthy();
  await waitFor(() => expect(v.getByTestId('habits-ring-tile-h1').props.accessibilityLabel).toMatch(/Tuesday 13/));
});

it('the server late at midnight, back by another tab: the morning is the morning, and then nothing more is asked', async () => {
  const v = await open();
  await drawn(THU);
  await tabAndBack(); // still late: asked, and still yesterday
  serverDay = THU;
  await tabAndBack();
  await tapWater(v);
  expect(ticks()).toEqual([`h1 ${THU} true`]);
  await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  mockGet.mockClear();
  for (let i = 0; i < 5; i += 1) { await tabAndBack(); await drawn(THU); }
  expect(summaries()).toBe(0);
});

it('a phone that is a day ahead of the server for good: one question for each return, none by itself, and the ticks go to the server day', async () => {
  mockToday = THU;
  const v = await mount();
  await waitFor(() => expect(v.getByLabelText('Today, 2 of 3 habits done')).toBeTruthy());
  await act(async () => { await new Promise((r) => setTimeout(r, 200)); });
  expect(summaries()).toBe(1);
  for (let i = 0; i < 3; i += 1) await drawn(THU);
  await act(async () => { await new Promise((r) => setTimeout(r, 200)); });
  expect(summaries()).toBe(4);
  await fireEvent.press(v.getByTestId('habits-ring-tile-h2'));
  expect(ticks()).toEqual([`h2 ${TODAY} true`]);
});

it('PROBE: the late clock, and a first tap that is quicker than the second answer', async () => {
  const v = await open();
  await drawn(THU);
  let answer!: () => void;
  mockGet.mockImplementationOnce(() => new Promise((done) => { answer = () => done({ data: { ...SUMMARY, today: THU } }); }));
  await drawn(THU);
  await fireEvent.press(v.getByTestId('habits-ring-tile-h1'));
  await act(async () => { answer(); await new Promise((r) => setTimeout(r, 10)); });
  expect(ticks()).toEqual([`h1 ${THU} true`]);
});
