// @ts-nocheck
/** LO lens, round 2 on growth-project-mobile#1216: one client over three days on one page, as shipped (the ring on), on the phone's own clock. */
import React from 'react';
import { AccessibilityInfo, Alert, AppState } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockList = jest.fn();
const mockSave = jest.fn();
const mockGet = jest.fn();
const mockHabits = jest.fn();
const mockLog = jest.fn();
const mockNav = { navigate: jest.fn(), setOptions: jest.fn() };
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn(), patch: jest.fn() },
  coachApi: {},
  habitsApi: { getAll: () => mockHabits(), getLogs: jest.fn(async () => ({ data: [] })), logHabit: (...a: unknown[]) => mockLog(...a), create: jest.fn(), delete: jest.fn() },
  checkInsApi: { list: (...a: unknown[]) => mockList(...a), save: (...a: unknown[]) => mockSave(...a) },
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, status: 'active', checking: false, confirmedActive: true, refreshEntitlement: jest.fn(), openPlans: jest.fn() }),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1', role: 'student', firstName: 'Jordan', coach_id: 'coach-1' }) }));
jest.mock('../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'coach-1', name: 'Sam Carter' }], isLoading: false }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useFocusEffect: jest.fn(), NavigationContext: require('react').createContext(undefined) }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { habitsRing: true, romanCompetencePill: false, romanChat: true, romanStreakBackendLive: true } }));
jest.mock('../../../ui/charts/StyleCMarks', () => {
  const { createElement } = require('react');
  const { View } = require('react-native');
  return { SegmentedRing: (p: { label: string; testID?: string; children?: unknown }) => createElement(View, { testID: p.testID, accessible: true, accessibilityLabel: p.label }, p.children) };
});

import { getTodayString } from '../../../utils/date';
import { CheckInSent } from '../../coach/client-detail/CheckInSent';
import { checkInDraftFields } from '../../coach/client-detail/useClientDetailData';
import { ENERGY_LABELS, MOOD_LABELS } from '../habits/constants';
import HabitsScreen from '../HabitsScreen';

type Body = { date: string; mood?: number | null; energy?: number | null; sleep_hours?: number | null; notes?: string | null };
type Row = { id: string; date: string; mood: number | null; energy: number | null; sleep_hours: number | null; notes: string | null; coach_reviewed_at: null };
const [WED, THU, FRI, SAT] = ['2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17'];
const LINE = 'Anything worth noting about today';
const SAVED = 'Saved for today. Change anything and update.';
const NOTHING = { mood: '', energy: '', hours: '\u2014', line: '' };

let rows: Record<string, Row>;
let ticks: string[];
let posted: Body[];
let front: Array<(s: string) => void>;
let client: QueryClient;
function keep(body: Body) {
  const row: Row = { ...(rows[body.date] ?? { id: body.date, date: `${body.date}T00:00:00.000Z`, mood: null, energy: null, sleep_hours: null, notes: null, coach_reviewed_at: null }) };
  if (body.mood != null) row.mood = body.mood;
  if (body.energy != null) row.energy = body.energy;
  if (body.sleep_hours != null) row.sleep_hours = body.sleep_hours;
  if (body.notes !== undefined) row.notes = body.notes === null ? null : body.notes.trim();
  rows[body.date] = row;
  return { data: row };
}
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const at = (day: number, hour: number, minute = 0, second = 0) => new Date(2026, 9, day, hour, minute, second);
/** The phone slept: no timer ran meanwhile. It is taken up and the app comes to the front. */
async function wake(day: number, hour: number, minute = 0) {
  await act(async () => { front.forEach((say) => say('background')); });
  jest.setSystemTime(at(day, hour, minute));
  await act(async () => { [...front].forEach((say) => say('active')); });
  await pass(50);
}

beforeEach(() => {
  jest.useFakeTimers({ now: at(14, 22, 10), doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  rows = {}; posted = []; front = []; ticks = [WED];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((what: string, say: (s: string) => void) => {
    if (what === 'change') front.push(say);
    return { remove: () => { front = front.filter((one) => one !== say); } };
  }) as never);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  mockList.mockReset().mockImplementation(async ({ from }: { from: string }) => ({ data: rows[from] ? [rows[from]] : [] }));
  mockSave.mockReset().mockImplementation(async (body: Body) => { posted.push(JSON.parse(JSON.stringify(body))); return keep(body); });
  mockHabits.mockReset().mockImplementation(async () => ({ data: [{
    id: 'h1', user_id: 'client-1', name: 'Water', created_at: '', schedule_kind: 'daily', schedule_days: [], run_days: 3, best_run_days: null, assigned_by_coach_id: null, week: { planned: 7, done: 3 },
    logs: ticks.map((d) => ({ id: d, habit_id: 'h1', user_id: 'client-1', date: `${d}T00:00:00.000Z`, completed: true })),
  }] }));
  mockGet.mockReset().mockImplementation(async () => ({ data: { today: getTodayString(), days: [12, 13, 14, 15, 16, 17, 18].map((d) => ({ date: `2026-10-${d}`, planned: 1, done: ticks.includes(`2026-10-${d}`) ? 1 : 0 })) } }));
  mockLog.mockReset().mockImplementation(async () => ({ data: {} }));
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: 600_000 }, mutations: { retry: false } } });
});
afterEach(() => { client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

async function open(tab: 'checkin' | 'habits' = 'checkin') {
  const view = await render(<QueryClientProvider client={client}><HabitsScreen initialTab={tab} /></QueryClientProvider>);
  await pass(50);
  if (tab === 'checkin') await waitFor(() => expect(view.getByTestId('checkin-save')).toBeTruthy());
  return view;
}
type V = Awaited<ReturnType<typeof open>>;
const tap = (v: V, label: string) => fireEvent.press(v.getByLabelText(label));
const write = (v: V, words: string) => fireEvent.changeText(v.getByPlaceholderText(LINE), words);
const save = async (v: V) => { await fireEvent.press(v.getByTestId('checkin-save')); await pass(50); };
const button = (v: V) => v.getByTestId('checkin-save').props.accessibilityLabel;
const shown = (v: V) => {
  const chosen = (words: string[]) => words.slice(1).filter((w) => v.getByLabelText(w).props.accessibilityState.checked).join(' and ');
  return { mood: chosen(MOOD_LABELS), energy: chosen(ENERGY_LABELS), hours: v.getByLabelText(/^(No hours yet|[\d.]+ hours?)$/).props.children, line: v.getByPlaceholderText(LINE).props.value };
};
/** What the coach reads of one day, from the row the server keeps. */
async function coachReads(day: string) {
  if (!rows[day]) return null;
  const v = await render(<CheckInSent sent={checkInDraftFields(rows[day] as unknown as Record<string, unknown>)} style={null} />);
  const words = v.getAllByText(/./).map((t) => String(t.props.children).replace(/\u00A0/g, ' '));
  await v.unmount();
  return words;
}

it('A three days on one page: each day is what was said that day, and the coach reads no more', async () => {
  const view = await open();
  await tap(view, 'Good'); await tap(view, 'Low'); await tap(view, 'Increase sleep hours'); await tap(view, 'Increase sleep hours'); await write(view, 'Legs heavy.');
  await save(view);
  await pass(3000);
  expect(view.getByText(SAVED)).toBeTruthy();
  await wake(15, 6, 50);
  expect(shown(view)).toEqual(NOTHING);
  expect(view.queryByText(SAVED)).toBeNull();
  expect(view.queryByText('Check-in saved')).toBeNull();
  expect(view.getByText('Last check-in Wed, Oct 14')).toBeTruthy();
  expect(button(view)).toBe('Save check-in');
  await write(view, 'Slept badly');
  await save(view);
  await pass(3000);
  await wake(15, 12, 5);
  expect(shown(view)).toEqual({ ...NOTHING, line: 'Slept badly' });
  expect(view.getByText(SAVED)).toBeTruthy();
  await wake(17, 9, 0);
  expect(shown(view)).toEqual(NOTHING);
  expect(view.getByText('Last check-in Thu, Oct 15')).toBeTruthy();
  await tap(view, 'Increase sleep hours');
  await save(view);
  expect(posted).toEqual([{ date: WED, mood: 4, energy: 2, sleep_hours: 7.5, notes: 'Legs heavy.' }, { date: THU, notes: 'Slept badly' }, { date: SAT, sleep_hours: 7 }]);
  expect(await coachReads(WED)).toEqual(['Legs heavy.', 'Mood 4/5 \u00B7 Energy 2/5 \u00B7 Sleep 7.5 h']);
  expect(await coachReads(THU)).toEqual(['Slept badly']);
  expect(await coachReads(FRI)).toBeNull();
  expect(await coachReads(SAT)).toEqual(['Sleep 7 h']);
  expect(Alert.alert).not.toHaveBeenCalled();
});

it('B half a line before midnight and the rest after it, app in front; and a second midnight on the same page', async () => {
  const view = await open();
  await pass(109 * 60_000 + 40_000); // 23:59:40
  await write(view, 'Cannot sl');
  const box = view.getByPlaceholderText(LINE);
  await pass(30_000);
  expect(getTodayString()).toBe(THU);
  expect(view.getByPlaceholderText(LINE) === box).toBe(true);
  expect(shown(view)).toEqual({ ...NOTHING, line: 'Cannot sl' });
  await write(view, 'Cannot sleep');
  await save(view);
  expect(posted).toEqual([{ date: THU, notes: 'Cannot sleep' }]);
  expect(rows[WED]).toBeUndefined();
  await pass(24 * 3600_000); // still in front, 0:00 on Friday
  expect(getTodayString()).toBe(FRI);
  expect(shown(view)).toEqual(NOTHING);
  expect(button(view)).toBe('Save check-in');
});

it('C a word added before midnight to a line that was saved: where does the old line go', async () => {
  const view = await open();
  await write(view, 'Legs heavy.');
  await save(view);
  await pass(109 * 60_000 + 30_000);
  await write(view, 'Legs heavy. And');
  await pass(60_000);
  await write(view, 'Legs heavy. And the knee.');
  await save(view);
  expect([await coachReads(WED), await coachReads(THU)]).toEqual([['Legs heavy.'], ['Legs heavy. And the knee.']]);
});

it('D a save on its way as the day turns, and the same answer tapped again for the new day: the tap counts', async () => {
  let answer!: () => void;
  mockSave.mockImplementationOnce((body: Body) => new Promise((done) => { posted.push(JSON.parse(JSON.stringify(body))); answer = () => done(keep(body)); }));
  const view = await open();
  await pass(109 * 60_000 + 55_000);
  await tap(view, 'Good');
  await save(view);
  await pass(10_000);
  expect(getTodayString()).toBe(THU);
  await tap(view, 'Good');
  await act(async () => { answer(); });
  await pass(50);
  expect(posted).toEqual([{ date: WED, mood: 4 }]);
  expect(shown(view)).toEqual({ ...NOTHING, mood: 'Good' });
});

it('E the page opened seconds before midnight, its first read still on its way: the new day can be written and saved', async () => {
  jest.setSystemTime(at(14, 23, 59, 55));
  mockList.mockImplementationOnce(() => new Promise(() => undefined));
  const view = await render(<QueryClientProvider client={client}><HabitsScreen initialTab="checkin" /></QueryClientProvider>);
  await pass(100);
  expect(view.queryByTestId('checkin-save')).toBeNull();
  await pass(10_000);
  expect(shown(view as V)).toEqual(NOTHING);
  await tap(view as V, 'Okay');
  await save(view as V);
  expect(posted).toEqual([{ date: THU, mood: 3 }]);
});

it('F the ring left open over night: a tick in the morning is for the morning', async () => {
  const view = await open('habits');
  await waitFor(() => expect(view.getByTestId('habits-ring-tile-h1')).toBeTruthy());
  expect(view.getByTestId('habits-ring-tile-h1').props.accessibilityState).toEqual({ checked: true });
  await wake(15, 6, 50);
  await pass(500);
  await fireEvent.press(view.getByTestId('habits-ring-tile-h1'));
  await pass(50);
  expect(mockLog.mock.calls).toEqual([['h1', expect.objectContaining({ date: THU, completed: true })]]);
});

it('G from the check-in of the new day to Habits: the ring is of the new day too', async () => {
  const view = await open('habits');
  await waitFor(() => expect(view.getByTestId('habits-ring-tile-h1')).toBeTruthy());
  await view.unmount();
  const next = await open();
  await wake(15, 6, 50);
  await fireEvent.press(next.getByTestId('habits-tab-habits'));
  await pass(500);
  await waitFor(() => expect(next.getByTestId('habits-ring-tile-h1').props.accessibilityState).toEqual({ checked: false }));
  await fireEvent.press(next.getByTestId('habits-ring-tile-h1'));
  await pass(50);
  expect(mockLog.mock.calls).toEqual([['h1', expect.objectContaining({ date: THU, completed: true })]]);
});

it('H yesterday\u2019s line emptied and not saved: the new day has nothing to save, and yesterday keeps its line', async () => {
  const view = await open();
  await write(view, 'Legs heavy.');
  await save(view);
  await write(view, '');
  await wake(15, 6, 50);
  await save(view);
  expect(view.getByText('Choose an answer or write a line first.')).toBeTruthy();
  expect(posted).toEqual([{ date: WED, notes: 'Legs heavy.' }]);
  expect(await coachReads(WED)).toEqual(['Legs heavy.']);
});

it('I no connection in the morning: the page says so and Try again brings the empty form', async () => {
  const view = await open();
  await tap(view, 'Good');
  await save(view);
  mockList.mockRejectedValue(new Error('Network Error'));
  await wake(15, 6, 50);
  await pass(500);
  expect(view.queryByTestId('checkin-save')).toBeNull();
  expect(view.getByText("Today's check-in did not load. Check your connection, then try again.")).toBeTruthy();
  mockList.mockImplementation(async ({ from }: { from: string }) => ({ data: rows[from] ? [rows[from]] : [] }));
  await fireEvent.press(view.getByText('Try again'));
  await pass(500);
  expect(shown(view)).toEqual(NOTHING);
  expect(button(view)).toBe('Save check-in');
});

it('J a save that the server refuses in the night is said when the phone is taken up, once, and Wednesday has no row nobody saved', async () => {
  let refuse!: () => void;
  mockSave.mockImplementationOnce(() => new Promise((_, no) => { refuse = () => no(new Error('No connection')); }));
  const view = await open();
  await tap(view, 'Bad');
  await write(view, 'Long day');
  await save(view);
  await wake(15, 6, 50);
  await act(async () => { refuse(); });
  await pass(50);
  expect(jest.mocked(Alert.alert).mock.calls).toEqual([["Couldn't save check-in", 'No connection']]);
  expect(shown(view)).toEqual({ ...NOTHING, mood: 'Bad', line: 'Long day' });
  expect(button(view)).toBe('Save check-in');
  expect(view.queryByText(SAVED)).toBeNull();
  expect(rows).toEqual({});
});
