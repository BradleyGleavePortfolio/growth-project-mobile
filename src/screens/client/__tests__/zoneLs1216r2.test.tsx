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


describe('A15 the app\u2019s own day in the zone of the phone', () => {
  const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
  const own = Intl.DateTimeFormat.prototype.resolvedOptions;
  const zone = (timeZone: string) => jest.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (this: Intl.DateTimeFormat) { return { ...own.call(this), timeZone }; });
  const back = async () => { await act(async () => { [...front].forEach((say) => say('active')); }); await pass(50); };
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-10-14T21:00:00.000Z'), doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] }); // Thursday 08:00 in Sydney, Wednesday 14:00 in Los Angeles
    mockDay = null;
  });
  afterEach(() => { jest.useRealTimers(); });
  it('saved in Sydney on Thursday, opened again in Los Angeles on Wednesday, then on Thursday there', async () => {
    zone('Australia/Sydney');
    rows[WED] = stored(WED, { mood: 2, notes: 'Packing' });
    const view = await open();
    await tap(view, 'Good');
    await save(view); await pass(50);
    expect(posted).toEqual([{ date: THU, mood: 4 }]);
    zone('America/Los_Angeles');
    await back();
    expect(shown(view)).toEqual({ ...NOTHING, mood: 'Bad', line: 'Packing' }); // Wednesday, as it was saved
    expect(button(view)).toBe('Update check-in');
    await tap(view, 'High');
    await save(view); await pass(50);
    expect(posted[1]).toEqual({ date: WED, mood: 2, energy: 4, notes: 'Packing' });
    jest.setSystemTime(new Date('2026-10-15T15:00:00.000Z')); // Thursday 08:00 there
    await back();
    expect(shown(view)).toEqual({ ...NOTHING, mood: 'Good' });
    expect(rows[THU]).toMatchObject({ mood: 4, energy: null });
  });
  it('the clock of the phone set back a day and on again: each day shows its own, nothing is sent', async () => {
    zone('America/Los_Angeles');
    rows[WED] = stored(WED, FULL);
    const view = await open();
    expect(shown(view).line).toBe('A good day');
    jest.setSystemTime(new Date('2026-10-13T21:00:00.000Z'));
    await back();
    expect(shown(view)).toEqual(NOTHING);
    jest.setSystemTime(new Date('2026-10-14T21:00:00.000Z'));
    await back();
    expect(shown(view).line).toBe('A good day');
    expect(posted).toEqual([]);
  });
});
