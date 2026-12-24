/**
 * CHECKIN-FINISH-M, the client's side: a check-in says only what the client chose. The real page over the app's own hooks,
 * beside a pretend server that keeps one row a day by the server's rule (check-ins.service.ts, check-ins.dto.ts): what is
 * left out stays as it is stored, a number cannot be taken away, a null note clears the note.
 */
import React from 'react';
import { AccessibilityInfo, Alert, AppState, Dimensions, Platform } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockList = jest.fn();
const mockSave = jest.fn();
jest.mock('../../../services/api', () => ({
  habitsApi: { getAll: jest.fn(async () => ({ data: [] })), getLogs: jest.fn(async () => ({ data: [] })), logHabit: jest.fn(), create: jest.fn(), delete: jest.fn() },
  checkInsApi: { list: (...a: unknown[]) => mockList(...a), save: (...a: unknown[]) => mockSave(...a) },
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, status: 'active', checking: false, confirmedActive: true, refreshEntitlement: jest.fn(), openPlans: jest.fn() }),
}));
const COACHED = { id: 'client-1', role: 'student', firstName: 'Jordan', coach_id: 'coach-1' };
let mockUser: Record<string, unknown> = COACHED;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'coach-1', name: 'Sam Carter' }], isLoading: false }) }));
let mockDay: string | null = '2026-10-14'; // null: the clock's own day
jest.mock('../../../utils/date', () => ({ ...jest.requireActual('../../../utils/date'), getGreeting: () => 'Good morning', getTodayString: () => mockDay ?? jest.requireActual('../../../utils/date').getTodayString() }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { habitsRing: false, romanCompetencePill: false, romanChat: true, romanStreakBackendLive: true } }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});

import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import { ENERGY_LABELS, MOOD_LABELS } from '../habits/constants';
import HabitsScreen from '../HabitsScreen';

type Row = { id: string; date: string; mood: number | null; energy: number | null; sleep_hours: number | null; notes: string | null; coach_reviewed_at: string | null };
type Sent = { date: string; mood?: number | null; energy?: number | null; sleep_hours?: number | null; notes?: string | null };
const [TUE, WED, THU] = ['2026-10-13', '2026-10-14', '2026-10-15'];
const ASK = 'Choose an answer or write a line first.';
const LINE = 'Anything worth noting about today';

let rows: Record<string, Row>;
let posted: Sent[]; // each request as it leaves the phone
let streak: { days: number; milestone: number | null };
let client: QueryClient;
let front: Array<(state: string) => void>; // who hears that the app comes to the front, now
const stored = (date: string, own: Partial<Row> = {}): Row => ({ id: date, date: `${date}T00:00:00.000Z`, mood: null, energy: null, sleep_hours: null, notes: null, coach_reviewed_at: null, ...own });
/** What the server does with one save, whichever phone it comes from. */
function keep(body: Sent): { data: Row & { streak: typeof streak } } {
  const { date, mood, energy, sleep_hours, notes } = body;
  const row = { ...(rows[date] ?? stored(date)) };
  if (mood != null) row.mood = mood;
  if (energy != null) row.energy = energy;
  if (sleep_hours != null) row.sleep_hours = sleep_hours;
  if (notes !== undefined) row.notes = notes === null ? null : notes.trim();
  rows[date] = row;
  return { data: { ...row, streak } };
}

beforeEach(() => {
  mockUser = COACHED;
  mockDay = WED;
  rows = {};
  posted = [];
  streak = { days: 1, milestone: null };
  front = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((what: string, say: (state: string) => void) => {
    if (what === 'change') front.push(say);
    return { remove: () => { front = front.filter((one) => one !== say); } };
  }) as never);
  mockList.mockReset().mockImplementation(async ({ from }: { from: string }) => ({ data: rows[from] ? [{ ...rows[from], streak }] : [] }));
  mockSave.mockReset().mockImplementation(async (body: Sent) => { const sent = JSON.parse(JSON.stringify(body)) as Sent; posted.push(sent); return keep(sent); });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear().mockImplementation(() => undefined);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  Dimensions.set({ window: { width: 390, height: 844, scale: 3, fontScale: 1 } });
});
afterEach(() => { client.clear(); jest.restoreAllMocks(); });

const page = () => <QueryClientProvider client={client}><HabitsScreen initialTab="checkin" /></QueryClientProvider>;
async function open() {
  const view = await render(page());
  await waitFor(() => expect(view.getByTestId('checkin-save')).toBeTruthy());
  return view;
}
type View_ = Awaited<ReturnType<typeof open>>;
/** The page as a person finds it the next time, with nothing left on the phone. */
async function reopen(view: View_) {
  await view.unmount();
  client.clear();
  return open();
}
const tap = (view: View_, label: string) => fireEvent.press(view.getByLabelText(label));
const write = (view: View_, words: string) => fireEvent.changeText(view.getByPlaceholderText(LINE), words);
const save = (view: View_) => fireEvent.press(view.getByTestId('checkin-save'));
const button = (view: View_) => view.getByTestId('checkin-save').props.accessibilityLabel;
/** A save, waited for until the server has it and the page is still. */
async function saved(view: View_, count = 1) {
  await save(view);
  await waitFor(() => expect(posted).toHaveLength(count));
  await waitFor(() => expect(view.getByTestId('checkin-save').props.accessibilityState).toMatchObject({ busy: false }));
  await waitFor(() => expect(client.isFetching()).toBe(0));
}
/** What the page says the client answered: the chosen words, the hours as drawn and as spoken, the line. */
const shown = (view: View_) => {
  const chosen = (words: string[]) => words.slice(1).filter((w) => view.getByLabelText(w).props.accessibilityState.checked).join(' and ');
  const hours = view.getByLabelText(/^(No hours yet|[\d.]+ hours?)$/);
  return { mood: chosen(MOOD_LABELS), energy: chosen(ENERGY_LABELS), hours: hours.props.children, spoken: hours.props.accessibilityLabel, line: view.getByPlaceholderText(LINE).props.value };
};
const NOTHING = { mood: '', energy: '', hours: '\u2014', spoken: 'No hours yet', line: '' };
/** The page reads today's row again, as at a pull to refresh, and is drawn with it. */
const wait = () => act(async () => { await client.invalidateQueries({ queryKey: ['check-ins'] }); await new Promise((r) => setTimeout(r, 5)); });

/** The phone comes back to the app on another day, as after a night or in another time zone: the clock is there already, the app is told that it is in front. */
async function on(view: View_, day: string) {
  mockDay = day;
  await act(async () => { [...front].forEach((say) => say('active')); await new Promise((r) => setTimeout(r, 20)); });
  await waitFor(() => expect(view.getByTestId('checkin-save')).toBeTruthy());
}
const FULL = { mood: 4, energy: 3, sleep_hours: 7, notes: 'A good day' };
const SAVED = 'Saved for today. Change anything and update.';


const quiet = (ms = 20) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
/** A save that stays on its way until it is told what to do. */
function held() {
  const ends: { ok: () => void; no: () => void } = { ok: () => undefined, no: () => undefined };
  mockSave.mockImplementationOnce((body: Sent) => new Promise((done, refuse) => {
    const sent = JSON.parse(JSON.stringify(body)) as Sent;
    ends.ok = () => { posted.push(sent); done(keep(sent)); };
    ends.no = () => refuse(new Error('No connection'));
  }));
  return ends;
}
const FRI = '2026-10-16';

it('A1 two days later: empty, only the date of the last check-in, and one tap is for that day', async () => {
  rows[WED] = stored(WED, FULL);
  const view = await open();
  await on(view, FRI);
  expect(shown(view)).toEqual(NOTHING);
  expect(view.getByText('Last check-in Wed, Oct 14')).toBeTruthy();
  await tap(view, 'Good');
  await saved(view);
  expect(posted).toEqual([{ date: FRI, mood: 4 }]);
  expect(rows[WED]).toMatchObject(FULL);
});

it('A2 a word added to a SAVED line in the evening and not saved: what the morning shows and sends', async () => {
  rows[WED] = stored(WED, FULL);
  const view = await open();
  await write(view, 'A good day Headache.');
  await on(view, THU);
  expect(shown(view)).toEqual({ ...NOTHING, line: 'A good day Headache.' });
  await saved(view);
  expect(posted).toEqual([{ date: THU, notes: 'A good day Headache.' }]);
});

it('A3 hours stepped from the saved ones and not saved: alone in the body of the new day', async () => {
  rows[WED] = stored(WED, { ...FULL, sleep_hours: 8 });
  const view = await open();
  await tap(view, 'Increase sleep hours');
  await on(view, THU);
  expect(shown(view)).toEqual({ ...NOTHING, hours: '8.5\u00A0h', spoken: '8.5 hours' });
  await saved(view);
  expect(posted).toEqual([{ date: THU, sleep_hours: 8.5 }]);
});

it('A4 the same answer tapped for the new day while the old day\u2019s save is on its way is not lost', async () => {
  const end = held();
  const view = await open();
  await tap(view, 'Good');
  await save(view);
  await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
  await on(view, THU);
  await tap(view, 'Good');
  await act(async () => end.ok());
  await quiet();
  expect(shown(view).mood).toBe('Good');
});

it('A4b another answer tapped for the new day while the old day\u2019s save is on its way stays', async () => {
  const end = held();
  const view = await open();
  await tap(view, 'Good');
  await save(view);
  await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
  await on(view, THU);
  await tap(view, 'Great');
  await act(async () => end.ok());
  await quiet();
  expect(shown(view)).toEqual({ ...NOTHING, mood: 'Great' });
  await saved(view, 2);
  expect(posted).toEqual([{ date: WED, mood: 4 }, { date: THU, mood: 5 }]);
});

it('A5 a line saved on this page with Roman\u2019s milestone: neither the milestone nor the saved words stand there in the morning', async () => {
  streak = { days: 7, milestone: 7 };
  const view = await open();
  await write(view, 'Day seven');
  await saved(view);
  expect(view.getByTestId('checkin-streak')).toBeTruthy();
  await on(view, THU);
  expect(view.queryByTestId('checkin-streak')).toBeNull();
  expect(view.queryByText(SAVED)).toBeNull();
  expect(shown(view)).toEqual(NOTHING);
});

it('A7 the page is left with a save on its way and opened again; the save fails: said once, and the new page can save', async () => {
  await setUserCache({ id: 'client-1', email: 'jordan@example.com' });
  const end = held();
  const view = await open();
  await write(view, 'Keep me');
  await save(view);
  await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
  await view.unmount();
  const again = await open();
  await act(async () => end.no());
  await quiet();
  expect(jest.mocked(Alert.alert).mock.calls).toEqual([["Couldn't save check-in", 'No connection']]);
  expect(shown(again)).toEqual(NOTHING);
  await write(again, 'Keep me');
  await saved(again);
  expect(posted).toEqual([{ date: WED, notes: 'Keep me' }]);
  expect(Alert.alert).toHaveBeenCalledTimes(1);
  await clearUserCache();
});

it('A8 left, the day turned, then the save fails: said once', async () => {
  await setUserCache({ id: 'client-1', email: 'jordan@example.com' });
  const end = held();
  const view = await open();
  await write(view, 'Keep me');
  await save(view);
  await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
  await on(view, THU);
  await view.unmount();
  mockDay = FRI;
  await act(async () => end.no());
  await quiet();
  expect(jest.mocked(Alert.alert).mock.calls).toEqual([["Couldn't save check-in", 'No connection']]);
  await clearUserCache();
});

it('A11 a save answered after midnight: what the empty new page says in that moment', async () => {
  const end = held();
  const view = await open();
  await tap(view, 'Good');
  await save(view);
  await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
  await on(view, THU);
  await act(async () => end.ok());
  await quiet();
  expect({ says: view.queryByText('Check-in saved') !== null, button: button(view), page: shown(view) }).toEqual({ says: true, button: 'Save check-in', page: NOTHING });
});

it('A12 the first read is still on its way as the day turns: the old day\u2019s row never comes on the page, the new day\u2019s does', async () => {
  rows[WED] = stored(WED, FULL);
  rows[THU] = stored(THU, { mood: 1, notes: 'From the tablet' });
  const waitingReads: Record<string, () => void> = {};
  mockList.mockImplementation(({ from }: { from: string }) => new Promise((done) => { waitingReads[from] = () => done({ data: rows[from] ? [{ ...rows[from], streak }] : [] }); }));
  const view = await render(page());
  await quiet();
  expect(view.queryByTestId('checkin-save')).toBeNull(); // the first read keeps the form back
  await on(view, THU);
  expect(shown(view)).toEqual(NOTHING);
  await tap(view, 'Good');
  await act(async () => waitingReads[WED]());
  await quiet();
  expect(shown(view)).toEqual({ ...NOTHING, mood: 'Good' });
  await act(async () => waitingReads[THU]());
  await quiet();
  expect(shown(view)).toEqual({ ...NOTHING, mood: 'Good', line: 'From the tablet' });
  expect(button(view)).toBe('Update check-in');
});

it('A19 a saved line emptied in the evening and not saved is nothing in the morning: no null leaves the phone', async () => {
  rows[WED] = stored(WED, FULL);
  const view = await open();
  await write(view, '');
  await on(view, THU);
  expect(shown(view)).toEqual(NOTHING);
  await save(view);
  expect(view.getByText(ASK)).toBeTruthy();
  expect(posted).toEqual([]);
  expect(rows[WED].notes).toBe('A good day');
});

describe('A6 the morning without a signal, with the app\u2019s own three tries', () => {
  const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 9, 14, 23, 59, 30), doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
    mockDay = null;
    rows[WED] = stored(WED, FULL);
    client = new QueryClient({ defaultOptions: { queries: { retry: 2, retryDelay: (n) => Math.min(1000 * 2 ** n, 8000), gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  });
  afterEach(() => { jest.useRealTimers(); });
  const state = (view: View_) => (view.queryByTestId('checkin-save') ? 'form' : view.queryByTestId('checkin-error') ? 'did not load' : 'loading');

  it('nothing chosen: form, then did not load; Try again: form, then did not load', async () => {
    const view = await open();
    mockList.mockRejectedValue(new Error('No connection'));
    await pass(31_000);
    const seen = [state(view)];
    await pass(4_000);
    seen.push(state(view));
    await fireEvent.press(view.getByTestId('checkin-error-retry'));
    await pass(50);
    seen.push(state(view));
    await pass(4_000);
    seen.push(state(view));
    expect(seen).toEqual(['form', 'did not load', 'form', 'did not load']);
  });

  it('one answer chosen in those seconds: the form stays, and it can be saved', async () => {
    const view = await open();
    mockList.mockRejectedValue(new Error('No connection'));
    await pass(31_000);
    await tap(view, 'Good');
    await pass(10_000);
    expect(state(view)).toBe('form');
    await save(view);
    await pass(100);
    expect(posted).toEqual([{ date: THU, mood: 4 }]);
  });
});

it('A13 the Habits list as the day turns: yesterday\u2019s tick is gone and a tap ticks the new day', async () => {
  const { habitsApi } = jest.requireMock('../../../services/api') as { habitsApi: Record<string, jest.Mock> };
  habitsApi.getAll.mockResolvedValue({ data: [{ id: 'h1', name: 'Water', logs: [] }] });
  habitsApi.getLogs.mockImplementation(async (date: string) => ({ data: date === WED ? [{ id: 'l', habit_id: 'h1', date: WED, completed: true, value: 1 }] : [] }));
  habitsApi.logHabit.mockResolvedValue({ data: {} });
  const view = await render(<QueryClientProvider client={client}><HabitsScreen initialTab="habits" /></QueryClientProvider>);
  await waitFor(() => expect(view.getByText('Done for today.')).toBeTruthy());
  mockDay = THU;
  await act(async () => { [...front].forEach((say) => say('active')); await new Promise((r) => setTimeout(r, 20)); });
  await waitFor(() => expect(view.getByText('One habit waiting today.')).toBeTruthy());
  await fireEvent.press(view.getByText('Water'));
  await waitFor(() => expect(habitsApi.logHabit).toHaveBeenCalledWith('h1', expect.objectContaining({ date: THU, completed: true })));
});
