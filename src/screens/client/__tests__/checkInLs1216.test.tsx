/** Seat LS, growth-project-mobile#1216, round 1: the client's side, attacked. The set-up is the one of checkInOnlyChosen.test.tsx. */
import React from 'react';
import { AccessibilityInfo, Alert, AppState, Dimensions } from 'react-native';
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
let mockDay = '2026-10-14';
jest.mock('../../../utils/date', () => ({ ...jest.requireActual('../../../utils/date'), getGreeting: () => 'Good morning', getTodayString: () => mockDay }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { habitsRing: false, romanCompetencePill: false, romanChat: true, romanStreakBackendLive: true } }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});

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
/** The page reads today's row again, as at each return to the app, and is drawn with it. */
const wait = () => act(async () => { await client.invalidateQueries({ queryKey: ['check-ins'] }); await new Promise((r) => setTimeout(r, 5)); });

/** The phone comes back to the app, as after a night: the clock has moved on and the app is told that it is in front. */
async function comeBack(view: View_, day: string) {
  mockDay = day;
  const heard = jest.mocked(AppState.addEventListener).mock.calls.filter(([what]) => what === 'change').map(([, run]) => run);
  await act(async () => { for (const run of heard) run('active'); await new Promise((r) => setTimeout(r, 20)); });
  await waitFor(() => expect(view.getByTestId('checkin-save')).toBeTruthy()); // the new day has been read
}
const FULL = { mood: 4, energy: 3, sleep_hours: 7, notes: 'A good day' };

describe('LS: the app is opened the next morning on the page that was left open', () => {
  beforeEach(() => { jest.spyOn(AppState, 'addEventListener').mockClear().mockReturnValue({ remove: () => undefined } as never); rows[WED] = stored(WED, FULL); });

  it('LS1 the new day starts empty and does not say that it is saved', async () => {
    const view = await open();
    await comeBack(view, THU);
    expect(view.queryByText('Saved for today. Change anything and update.')).toBeNull();
    expect(shown(view)).toEqual(NOTHING);
  });

  it('LS2 a word added to the line in the box does not take yesterday\u2019s line into today', async () => {
    const view = await open();
    await comeBack(view, THU);
    await write(view, `${shown(view).line} Tired.`); // the box hands over all that stands in it
    await waitFor(() => expect(view.getByTestId('checkin-save')).toBeTruthy());
    await saved(view);
    expect(posted).toEqual([{ date: THU, notes: ' Tired.' }]);
  });

  it('LS3 the same mood as yesterday, tapped today, is an answer for today', async () => {
    const view = await open();
    await comeBack(view, THU);
    await tap(view, 'Good');
    await waitFor(() => expect(view.getByTestId('checkin-save')).toBeTruthy());
    expect(shown(view).mood).toBe('Good');
  });

  it('LS4 Update tapped on that page does not say "Check-in saved" over an empty new day', async () => {
    const view = await open();
    await comeBack(view, THU);
    await save(view);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect({ posted, says: view.queryByText('Check-in saved') !== null, line: shown(view).line }).toEqual({ posted: [], says: false, line: '' });
  });
});

describe('LS: holds', () => {
  it('LS5 plus and minus step from the saved hours, not from 7', async () => {
    rows[WED] = stored(WED, { sleep_hours: 8 });
    const view = await open();
    await tap(view, 'Increase sleep hours');
    expect(shown(view).hours).toBe('8.5\u00A0h');
    await tap(view, 'Decrease sleep hours');
    await tap(view, 'Decrease sleep hours');
    expect(shown(view).hours).toBe('7.5\u00A0h');
  });

  it('LS6 a read that left before the save and answers after it does not bring the old row back', async () => {
    rows[WED] = stored(WED, { mood: 2 });
    const view = await open();
    let old!: () => void;
    mockList.mockImplementationOnce(() => new Promise((done) => { const before = [{ ...rows[WED], streak }]; old = () => done({ data: before }); }));
    await act(async () => { void client.refetchQueries({ queryKey: ['check-ins', 'day', WED] }); });
    await tap(view, 'Great');
    await save(view);
    await waitFor(() => expect(posted).toHaveLength(1));
    await act(async () => { old(); await new Promise((r) => setTimeout(r, 20)); });
    expect(shown(view).mood).toBe('Great');
    expect(client.getQueryData<Row>(['check-ins', 'day', WED])?.mood).toBe(5);
  });

  it('LS7 a changed answer put back to the saved one while it saves is not lost and not sent wrong', async () => {
    let answer!: () => void;
    mockSave.mockImplementationOnce((body: Sent) => new Promise((done) => { posted.push(JSON.parse(JSON.stringify(body))); answer = () => done(keep(posted[0])); }));
    rows[WED] = stored(WED, { mood: 2 });
    const view = await open();
    await tap(view, 'Good');
    await save(view);
    await waitFor(() => expect(posted).toHaveLength(1));
    await tap(view, 'Bad'); // back to what was saved before
    await act(async () => { answer(); await new Promise((r) => setTimeout(r, 20)); });
    expect(shown(view).mood).toBe('Bad');
    await saved(view, 2);
    expect(rows[WED].mood).toBe(2);
  });

  it('LS8 two saves one after the other: the second one carries only what stands on the page', async () => {
    const view = await open();
    await tap(view, 'Good');
    await saved(view);
    await tap(view, 'Low');
    await write(view, '  ');
    await saved(view, 2);
    expect(posted).toEqual([{ date: WED, mood: 4 }, { date: WED, mood: 4, energy: 2 }]);
  });
});

describe('LS: on main the same', () => {
  it('LS9 a save that fails after the client has left the page is said', async () => {
    let fail!: () => void;
    mockSave.mockImplementationOnce(() => new Promise((_, no) => { fail = () => no(new Error('No connection')); }));
    const view = await open();
    await write(view, 'Keep me');
    await save(view);
    await view.unmount();
    await act(async () => { fail(); await new Promise((r) => setTimeout(r, 20)); });
    expect(Alert.alert).toHaveBeenCalled();
  });
});
