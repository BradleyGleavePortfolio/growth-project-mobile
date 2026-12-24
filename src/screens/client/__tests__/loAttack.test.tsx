/**
 * CHECKIN-FINISH-M, the client's side: a check-in says only what the client chose. The real page over the app's own hooks,
 * beside a pretend server that keeps one row a day by the server's rule (check-ins.service.ts, check-ins.dto.ts): what is
 * left out stays as it is stored, a number cannot be taken away, a null note clears the note.
 */
import React from 'react';
import { AccessibilityInfo, Alert, Dimensions, Platform } from 'react-native';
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


describe('LO attacks, the client', () => {
  it('plus and minus go on from the saved hours', async () => {
    rows[WED] = stored(WED, { sleep_hours: 6.5 });
    const view = await open();
    await tap(view, 'Decrease sleep hours');
    expect(shown(view)).toMatchObject({ hours: '6\u00A0h', spoken: '6 hours' });
    await saved(view);
    expect(posted).toEqual([{ date: WED, sleep_hours: 6 }]);
    await tap(view, 'Increase sleep hours');
    expect(shown(view)).toMatchObject({ hours: '6.5\u00A0h' });
  });
  it('the line over Save goes when a later read brings a check-in from another phone', async () => {
    const view = await open();
    await save(view);
    expect(view.getByText(ASK)).toBeTruthy();
    keep({ date: WED, mood: 5 });
    await wait();
    expect(shown(view).mood).toBe('Great');
    expect(view.queryByText(ASK)).toBeNull();
  });
  it('a line with spaces around it comes back as the server keeps it, and nothing is left unsaved', async () => {
    const view = await open();
    await write(view, '  Tired today  \n');
    await saved(view);
    expect(shown(view).line).toBe('Tired today');
    await saved(view, 2);
    expect(posted[1]).toEqual({ date: WED, notes: 'Tired today' });
  });
  it('the page closed while it saves, opened again before the answer: the row comes in, the new letters stay', async () => {
    let answer!: () => void;
    mockSave.mockImplementationOnce((body: Sent) => new Promise((done) => { posted.push(JSON.parse(JSON.stringify(body))); answer = () => done(keep(posted[0])); }));
    const first = await open();
    await tap(first, 'Good');
    await save(first);
    await waitFor(() => expect(posted).toHaveLength(1));
    await first.unmount();
    const view = await open();
    expect(shown(view)).toEqual(NOTHING);
    await write(view, 'More');
    await act(async () => answer());
    await waitFor(() => expect(shown(view)).toEqual({ ...NOTHING, mood: 'Good', line: 'More' }));
    expect(button(view)).toBe('Update check-in');
  });
  it('a first read that fails: no Save, Try again; then the form is empty and right', async () => {
    mockList.mockRejectedValueOnce(new Error('No connection'));
    const view = await render(page());
    await waitFor(() => expect(view.getByTestId('checkin-error')).toBeTruthy());
    expect(view.queryByTestId('checkin-save')).toBeNull();
    await fireEvent.press(view.getByTestId('checkin-error-retry'));
    await waitFor(() => expect(view.getByTestId('checkin-save')).toBeTruthy());
    expect(shown(view)).toEqual(NOTHING);
  });
  it('a failed save sent again is the same body, and one row', async () => {
    mockSave.mockImplementationOnce(async (body: Sent) => { posted.push(JSON.parse(JSON.stringify(body))); throw new Error('No connection'); });
    const view = await open();
    await write(view, 'Keep me');
    await save(view);
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    await saved(view, 2);
    expect(posted[1]).toEqual(posted[0]);
    expect(shown(view)).toEqual({ ...NOTHING, line: 'Keep me' });
  });
  it('MEASURE the foot at large text and over a keyboard', async () => {
    const out: string[] = [];
    for (const [width, height, kb] of [[320, 568, 0], [360, 640, 0], [375, 667, 0], [390, 844, 0], [430, 932, 0], [320, 568, 253], [360, 640, 280], [375, 667, 260], [390, 844, 336]]) {
      for (const fontScale of [1, 1.3, 2, 3.1]) {
        await act(async () => Dimensions.set({ window: { width, height, scale: 3, fontScale } }));
        const view = await open();
        await save(view);
        const room = height - 64 - (kb || 64);
        const laid = onPhone([view.toJSON() as unknown as Part], { width, height: room, fontScale });
        const [line, press] = [laid.find((p) => p.part.children?.[0] === ASK)!, laid.find((p) => p.part.props.testID === 'checkin-save')!];
        const list = laid.find((p) => p.part.props.testID === 'habits-screen-scroll')!;
        const r = Math.round;
        out.push(`${width}x${height} kb${kb} @${fontScale}: list ${r(list.height)}, line ${r(line.y)}-${r(line.y + line.height)}, Save ${r(press.y)}-${r(press.y + press.height)} of ${room}${press.y + press.height > room ? ' CUT' : ''}`);
        await view.unmount();
      }
    }
    console.error(`\u25CF MEASURE\n${out.map((o) => `\u25CF ${o}`).join('\n')}`);
  });
});
