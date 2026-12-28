import { notifyManager as lateBy } from '@tanstack/react-query';
const lateClock = setTimeout;
lateBy.setScheduler((told) => { lateClock(told, 10); });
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
  checkInsApi: { list: (...a: unknown[]) => mockList(...a), save: (...a: unknown[]) => mockSave(...a), ask: async () => ({ data: { ask: null } }) },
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

/** The page and what holds its open side: the route in the app, a state here. */
function Sides() {
  const [side, setSide] = React.useState<'habits' | 'checkin'>('checkin');
  return <HabitsScreen initialTab={side} onTab={setSide} />;
}
const page = () => <QueryClientProvider client={client}><Sides /></QueryClientProvider>;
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

it('nothing is chosen until the client chooses it', async () => {
  expect(shown(await open())).toEqual(NOTHING);
});

describe('only what was chosen is sent, and that is what the page shows when it is opened again', () => {
  const good = (v: View_) => tap(v, 'Good'), low = (v: View_) => tap(v, 'Low'), plus = (v: View_) => tap(v, 'Increase sleep hours'), line = (v: View_) => write(v, 'Legs heavy.');
  it.each<[string, Array<(v: View_) => unknown>, Omit<Sent, 'date'>, Partial<typeof NOTHING>]>([
    ['a line only', [line], { notes: 'Legs heavy.' }, { line: 'Legs heavy.' }],
    ['a mood only', [good], { mood: 4 }, { mood: 'Good' }],
    ['energy only', [low], { energy: 2 }, { energy: 'Low' }],
    ['sleep only', [plus], { sleep_hours: 7 }, { hours: '7\u00A0h', spoken: '7 hours' }],
    ['a mood and energy', [good, low], { mood: 4, energy: 2 }, { mood: 'Good', energy: 'Low' }],
    ['a mood and sleep', [good, plus], { mood: 4, sleep_hours: 7 }, { mood: 'Good', hours: '7\u00A0h', spoken: '7 hours' }],
    ['energy and sleep', [low, plus], { energy: 2, sleep_hours: 7 }, { energy: 'Low', hours: '7\u00A0h', spoken: '7 hours' }],
    ['all of it', [good, low, plus, line], { mood: 4, energy: 2, sleep_hours: 7, notes: 'Legs heavy.' }, { mood: 'Good', energy: 'Low', hours: '7\u00A0h', spoken: '7 hours', line: 'Legs heavy.' }],
    ['a mood and a line of spaces', [good, (v) => write(v, '  \n ')], { mood: 4 }, { mood: 'Good' }],
  ])('%s', async (_name, answers, body, after) => {
    const view = await open();
    for (const answer of answers) await answer(view);
    await saved(view);
    expect(posted).toEqual([{ date: WED, ...body }]);
    expect(shown(view)).toEqual({ ...NOTHING, ...after }); // the page itself, right after the save
    expect(button(view)).toBe('Update check-in');
    const again = await reopen(view);
    expect(shown(again)).toEqual({ ...NOTHING, ...after });
    expect(button(again)).toBe('Update check-in');
  });

  it.each(['Increase sleep hours', 'Decrease sleep hours'])('%s first: 7 hours, and half an hour from there', async (first) => {
    const view = await open();
    await tap(view, first);
    expect(shown(view)).toMatchObject({ hours: '7\u00A0h', spoken: '7 hours' });
    await tap(view, 'Increase sleep hours');
    expect(shown(view)).toMatchObject({ hours: '7.5\u00A0h', spoken: '7.5 hours' });
    await tap(view, 'Decrease sleep hours');
    await tap(view, 'Decrease sleep hours');
    expect(shown(view)).toMatchObject({ hours: '6.5\u00A0h' });
  });

  it('0 hours is an answer: sent, and shown again; it ends at 0 and at 14', async () => {
    const view = await open();
    for (let i = 0; i < 17; i++) await tap(view, 'Decrease sleep hours');
    expect(shown(view)).toMatchObject({ hours: '0\u00A0h', spoken: '0 hours' });
    await saved(view);
    expect(posted).toEqual([{ date: WED, sleep_hours: 0 }]);
    const again = await reopen(view);
    expect(shown(again)).toEqual({ ...NOTHING, hours: '0\u00A0h', spoken: '0 hours' });
    for (let i = 0; i < 30; i++) await tap(again, 'Increase sleep hours');
    expect(shown(again)).toMatchObject({ hours: '14\u00A0h' });
  });

  it('a client without a coach: the same', async () => {
    mockUser = { ...COACHED, coach_id: null };
    const view = await open();
    expect(shown(view)).toEqual(NOTHING);
    await write(view, 'Legs heavy.');
    await saved(view);
    expect(posted).toEqual([{ date: WED, notes: 'Legs heavy.' }]);
  });
});

describe('Save with nothing chosen and no line', () => {
  const asks = (view: View_) => view.queryByText(ASK) !== null;

  it('sends nothing and says over the button what is missing, until the first answer', async () => {
    const view = await open();
    expect(asks(view)).toBe(false);
    await save(view);
    expect(asks(view)).toBe(true);
    expect(view.getByText(ASK).props.accessibilityLiveRegion).toBe('polite');
    expect(button(view)).toBe('Save check-in');
    expect(view.getByTestId('checkin-save').props.accessibilityState).toMatchObject({ disabled: false, busy: false });
    await tap(view, 'Okay');
    expect(asks(view)).toBe(false);
    expect(posted).toEqual([]);
  });

  it.each<[string, (v: View_) => unknown]>([['the first letter', (v) => write(v, 'L')], ['the hours', (v) => tap(v, 'Increase sleep hours')]])('%s takes it away too', async (_name, first) => {
    const view = await open();
    await save(view);
    await first(view);
    expect(asks(view)).toBe(false);
    await write(view, ''); // and it does not come back by itself
    expect(asks(view)).toBe(false);
  });

  it('a line of spaces is no line', async () => {
    const view = await open();
    await write(view, '   \n');
    await save(view);
    expect(asks(view)).toBe(true);
    expect(posted).toEqual([]);
  });

  it('an iPhone reads it aloud at each tap; Android hears it by itself', async () => {
    const real = Platform.OS;
    const say = jest.mocked(AccessibilityInfo.announceForAccessibility);
    try {
      Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
      const view = await open();
      await save(view);
      await save(view);
      expect(say.mock.calls).toEqual([[ASK], [ASK]]);
      Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
      await save(view);
      expect(say).toHaveBeenCalledTimes(2);
    } finally {
      Object.defineProperty(Platform, 'OS', { configurable: true, get: () => real });
    }
  });

  it('goes when a later read brings a check-in from another phone', async () => {
    const view = await open();
    await save(view);
    expect(asks(view)).toBe(true);
    keep({ date: WED, mood: 5 });
    await wait();
    expect(shown(view).mood).toBe('Great');
    expect(asks(view)).toBe(false);
  });

  it('is gone when the client comes back from Habits', async () => {
    const view = await open();
    await save(view);
    await fireEvent.press(view.getByTestId('habits-tab-habits'));
    await fireEvent.press(await view.findByTestId('habits-tab-checkin'));
    expect(asks(view)).toBe(false);
  });

  // The page between the phone's back bar and its tab bar. The foot never gives way, so its button must end on the page.
  it.each([[360, 640], [375, 667], [390, 844]])('stands whole over the button on %i by %i, with text at 100, 130 and 200 percent', async (width, height) => {
    const off: string[] = [];
    for (const fontScale of [1, 1.3, 2]) {
      await act(async () => Dimensions.set({ window: { width, height, scale: 3, fontScale } }));
      const view = await open();
      await save(view);
      const room = height - 64 - 64;
      const laid = onPhone([view.toJSON() as unknown as Part], { width, height: room, fontScale });
      const [line, press] = [laid.find((p) => p.part.children?.[0] === ASK), laid.find((p) => p.part.props.testID === 'checkin-save')];
      const scroll = laid.find((p) => p.part.props.testID === 'habits-screen-scroll');
      if (!line || !press || !scroll) throw new Error('not drawn');
      const good = line.y >= scroll.y + scroll.height && line.y + line.height <= press.y && press.y + press.height <= room && scroll.height >= 100 && line.x >= 0 && line.x + line.width <= width;
      if (!good) off.push(`${fontScale}: list ${scroll.height}, line ${line.y} to ${line.y + line.height}, button ${press.y} to ${press.y + press.height} of ${room}`);
      await view.unmount();
    }
    expect(off).toEqual([]);
  });

  // As the coach's line over Send: past 200 percent it grows no further, so with the keyboard up Save stays on the page.
  it.each([[320, 568, 253], [360, 640, 260]])('its letters end at 200 percent, and Save ends over the keyboard at 310, on %i by %i', async (width, height, keyboard) => {
    const tall: number[] = [];
    for (const fontScale of [2, 3.1]) {
      await act(async () => Dimensions.set({ window: { width, height, scale: 3, fontScale } }));
      const view = await open();
      await save(view);
      const laid = onPhone([view.toJSON() as unknown as Part], { width, height: height - 64 - keyboard, fontScale });
      const [line, press] = [laid.find((p) => p.part.children?.[0] === ASK), laid.find((p) => p.part.props.testID === 'checkin-save')];
      if (!line || !press) throw new Error('not drawn');
      tall.push(Math.round(line.height));
      expect(press.y + press.height).toBeLessThanOrEqual(height - 64 - keyboard);
      await view.unmount();
    }
    expect(tall[1]).toBe(tall[0]);
  });
});

describe('Update on a check-in saved today', () => {
  it('opens with exactly what was saved: a missing number stays missing, and stays so after an update', async () => {
    rows[WED] = stored(WED, { sleep_hours: 6.5, notes: 'Slept well' });
    const view = await open();
    expect(shown(view)).toEqual({ ...NOTHING, hours: '6.5\u00A0h', spoken: '6.5 hours', line: 'Slept well' });
    await tap(view, 'Energized');
    await saved(view);
    expect(posted).toEqual([{ date: WED, energy: 5, sleep_hours: 6.5, notes: 'Slept well' }]);
  });

  it('minus and plus go on from the saved hours', async () => {
    rows[WED] = stored(WED, { sleep_hours: 6.5 });
    const view = await open();
    await tap(view, 'Decrease sleep hours');
    expect(shown(view)).toMatchObject({ hours: '6\u00A0h', spoken: '6 hours' });
    await saved(view);
    expect(posted).toEqual([{ date: WED, sleep_hours: 6 }]);
  });

  it('LS5 plus and minus step from the saved hours, not from 7', async () => {
    rows[WED] = stored(WED, { sleep_hours: 8 });
    const view = await open();
    await tap(view, 'Increase sleep hours');
    expect(shown(view).hours).toBe('8.5\u00A0h');
    await tap(view, 'Decrease sleep hours');
    await tap(view, 'Decrease sleep hours');
    expect(shown(view).hours).toBe('7.5\u00A0h');
  });

  it('a second tap on an answer does nothing: neither takes it back nor makes it a change of its own', async () => {
    rows[WED] = stored(WED, { mood: 4 });
    const view = await open();
    await tap(view, 'Good');
    expect(shown(view).mood).toBe('Good');
    keep({ date: WED, mood: 1 }); // from another phone
    await wait();
    expect(shown(view).mood).toBe('Awful');
  });

  it('an emptied line is taken away, also when it was all there was', async () => {
    rows[WED] = stored(WED, { mood: 4, notes: 'Please forget this' });
    const view = await open();
    await write(view, '');
    await saved(view);
    expect(posted).toEqual([{ date: WED, mood: 4, notes: null }]);
    expect(shown(view)).toEqual({ ...NOTHING, mood: 'Good' });
    await view.unmount();
    client.clear();
    rows[WED] = stored(WED, { notes: 'Please forget this' });
    const only = await open();
    await write(only, ' ');
    await saved(only, 2);
    expect(posted[1]).toEqual({ date: WED, notes: null });
    expect(shown(await reopen(only))).toEqual(NOTHING);
  });

  it('with nothing in it and nothing chosen there is nothing to save', async () => {
    rows[WED] = stored(WED);
    const view = await open();
    expect(button(view)).toBe('Update check-in');
    await save(view);
    expect(view.getByText(ASK)).toBeTruthy();
    expect(posted).toEqual([]);
  });
});

describe('what is not saved yet stays', () => {
  it('when the coach reviews the check-in while the client changes it', async () => {
    rows[WED] = stored(WED, { mood: 2, energy: 3, notes: 'Tired' });
    const view = await open();
    await tap(view, 'Great');
    await tap(view, 'Increase sleep hours');
    await write(view, 'Tired, but better');
    rows[WED] = { ...rows[WED], coach_reviewed_at: '2026-10-14T15:00:00.000Z' };
    await wait();
    expect(shown(view)).toEqual({ mood: 'Great', energy: 'Normal', hours: '7\u00A0h', spoken: '7 hours', line: 'Tired, but better' });
    await write(view, ''); // an emptied line is a change as well
    await wait();
    expect(shown(view).line).toBe('');
  });

  it('while another phone saves: its answers come in, and this one sends none of its own guesses', async () => {
    const view = await open();
    await write(view, 'From this phone');
    keep({ date: WED, mood: 5, sleep_hours: 8 }); // the other phone; this page has not heard of it
    await saved(view);
    expect(posted).toEqual([{ date: WED, notes: 'From this phone' }]);
    expect(shown(view)).toEqual({ ...NOTHING, mood: 'Great', hours: '8\u00A0h', spoken: '8 hours', line: 'From this phone' });
    keep({ date: WED, mood: 1 }); // and once more after this one's save
    await wait();
    expect(shown(view).mood).toBe('Awful');
  });

  it('when it is changed while the save is on its way', async () => {
    let answer!: () => void;
    mockSave.mockImplementationOnce((body: Sent) => new Promise((done) => { posted.push(JSON.parse(JSON.stringify(body))); answer = () => done(keep(posted[0])); }));
    const view = await open();
    await tap(view, 'Good');
    await write(view, 'One');
    await save(view);
    await waitFor(() => expect(posted).toHaveLength(1));
    await write(view, 'One and two');
    await tap(view, 'High');
    await act(async () => answer());
    await waitFor(() => expect(button(view)).toBe('Update check-in'));
    await wait();
    expect(posted).toEqual([{ date: WED, mood: 4, notes: 'One' }]);
    expect(shown(view)).toEqual({ ...NOTHING, mood: 'Good', energy: 'High', line: 'One and two' });
    await saved(view, 2);
    expect(posted[1]).toEqual({ date: WED, mood: 4, energy: 4, notes: 'One and two' });
  });

  it('when the save fails, all of it', async () => {
    mockSave.mockRejectedValueOnce(new Error('No connection'));
    const view = await open();
    await tap(view, 'Bad');
    await tap(view, 'Decrease sleep hours');
    await write(view, 'Keep me');
    await save(view);
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith("Couldn't save check-in", 'No connection'));
    await wait();
    expect(shown(view)).toEqual({ mood: 'Bad', energy: '', hours: '7\u00A0h', spoken: '7 hours', line: 'Keep me' });
    expect(button(view)).toBe('Save check-in');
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

  it('and what was saved stands on the save\u2019s own answer when the next read fails', async () => {
    rows[WED] = stored(WED, { mood: 2 });
    const view = await open();
    await tap(view, 'Good');
    mockList.mockRejectedValue(new Error('No connection'));
    await saved(view);
    expect(shown(view)).toEqual({ ...NOTHING, mood: 'Good' });
    await tap(view, 'Low');
    await saved(view, 2);
    expect(posted[1]).toEqual({ date: WED, mood: 4, energy: 2 });
    expect(shown(view)).toEqual({ ...NOTHING, mood: 'Good', energy: 'Low' });
  });
});

describe('a save that fails is said once, wherever the client is by then', () => {
  const SAID = ["Couldn't save check-in", 'No connection'];
  /** A save on its way, and the way to refuse it. */
  async function onItsWay() {
    await setUserCache({ id: 'client-1', email: 'jordan@example.com' });
    let refuse!: (e: Error) => void;
    mockSave.mockImplementationOnce(() => new Promise((_, no) => { refuse = no; }));
    const view = await open();
    await write(view, 'Keep me');
    await save(view);
    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
    return { view, fail: () => act(async () => { refuse(new Error('No connection')); await new Promise((r) => setTimeout(r, 20)); }) };
  }
  afterEach(() => clearUserCache());

  it('on the page', async () => {
    const { view, fail } = await onItsWay();
    await fail();
    expect(jest.mocked(Alert.alert).mock.calls).toEqual([SAID]);
    expect(shown(view).line).toBe('Keep me');
  });

  it('after the page was left, with the same words', async () => {
    const { view, fail } = await onItsWay();
    await view.unmount();
    await fail();
    expect(jest.mocked(Alert.alert).mock.calls).toEqual([SAID]);
  });

  it.each<[string, () => Promise<void>, number]>([
    ['nobody, once the client has signed out', async () => undefined, 0],
    ['nobody else who has signed in since', () => setUserCache({ id: 'client-2', email: 'riley@example.com' }), 0],
    ['the same client, signed in again', () => setUserCache({ id: 'client-1', email: 'jordan@example.com' }), 1],
  ])('it is said to %s', async (_who, signIn, times) => {
    const { view, fail } = await onItsWay();
    await view.unmount();
    await clearUserCache();
    client.clear(); // as signing out does
    await signIn();
    await fail();
    expect(Alert.alert).toHaveBeenCalledTimes(times);
  });
});

describe('the day changes while the page is open', () => {
  it.each([['past midnight', THU], ['into the day before, in another time zone', TUE]])('%s: the new day starts empty, and one tap sends nothing', async (_name, day) => {
    rows[WED] = stored(WED, { mood: 5, energy: 4, sleep_hours: 8, notes: 'A good day' });
    const view = await open();
    expect(shown(view)).toMatchObject({ mood: 'Great', line: 'A good day' });
    await on(view, day);
    expect(shown(view)).toEqual(NOTHING);
    expect(button(view)).toBe('Save check-in');
    await save(view);
    expect(view.getByText(ASK)).toBeTruthy();
    expect(posted).toEqual([]);
    await on(view, '2026-10-20'); // a day on which nobody tapped Save
    expect(shown(view)).toEqual(NOTHING);
    expect(view.queryByText(ASK)).toBeNull();
    await on(view, WED); // and back: the day as it was saved
    expect(shown(view)).toMatchObject({ mood: 'Great', energy: 'High', line: 'A good day' });
  });

  it('a line begun before midnight and not saved stays, and is the only thing sent for the new day', async () => {
    rows[WED] = stored(WED, { mood: 5, energy: 4 });
    const view = await open();
    await write(view, 'Cannot sleep');
    await on(view, THU);
    expect(shown(view)).toEqual({ ...NOTHING, line: 'Cannot sleep' });
    await saved(view);
    expect(posted).toEqual([{ date: THU, notes: 'Cannot sleep' }]);
    expect(rows[WED]).toMatchObject({ mood: 5, energy: 4, notes: null });
  });

  it('a save sent at 23:59 and answered at 0:01 is the old day\u2019s, and leaves nothing on the new one', async () => {
    let answer!: () => void;
    mockSave.mockImplementationOnce((body: Sent) => new Promise((done) => { posted.push(JSON.parse(JSON.stringify(body))); answer = () => done(keep(posted[0])); }));
    const view = await open();
    await tap(view, 'Good');
    await save(view);
    await waitFor(() => expect(posted).toEqual([{ date: WED, mood: 4 }]));
    await on(view, THU);
    await act(async () => answer());
    await waitFor(() => expect(shown(view)).toEqual(NOTHING));
    expect(button(view)).toBe('Save check-in');
    expect(client.getQueryData<Row>(['check-ins', 'day', WED])?.mood).toBe(4);
    expect(client.getQueryData(['check-ins', 'day', THU])).toBeNull();
  });

  it('a save sent at 23:59 that fails at 0:01 loses nothing: the answers stand on the new day, not saved, and go with it', async () => {
    let refuse!: (e: Error) => void;
    mockSave.mockImplementationOnce(() => new Promise((_, no) => { refuse = no; }));
    const view = await open();
    await tap(view, 'Good');
    await write(view, 'Long day');
    await save(view);
    await waitFor(() => expect(mockSave).toHaveBeenCalledWith({ date: WED, mood: 4, notes: 'Long day' }));
    await on(view, THU);
    await act(async () => { refuse(new Error('No connection')); await new Promise((r) => setTimeout(r, 20)); });
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    expect(shown(view)).toEqual({ ...NOTHING, mood: 'Good', line: 'Long day' });
    expect(button(view)).toBe('Save check-in');
    await saved(view);
    expect(posted).toEqual([{ date: THU, mood: 4, notes: 'Long day' }]);
  });

  it('a save of the old day that is answered on the new one does not name the new day the last check-in', async () => {
    rows[WED] = stored(WED, { mood: 5 });
    let answer!: () => void;
    const view = await open();
    mockSave.mockImplementationOnce((body: Sent) => new Promise((done) => { answer = () => done(keep(body)); }));
    await tap(view, 'Good');
    await save(view);
    await waitFor(() => expect(mockSave).toHaveBeenCalledWith(expect.objectContaining({ date: WED, mood: 4 })));
    await on(view, THU);
    await act(async () => { answer(); await new Promise((r) => setTimeout(r, 20)); });
    expect(view.getByText('Last check-in Wed, Oct 14')).toBeTruthy();
  });

  describe('B1: the app is opened the next morning on the page that was left open', () => {
    beforeEach(() => { rows[WED] = stored(WED, FULL); });

    it('LS1 the new day starts empty and does not say that it is saved', async () => {
      const view = await open();
      expect(view.getByText(SAVED)).toBeTruthy();
      await on(view, THU);
      expect(view.queryByText(SAVED)).toBeNull();
      expect(shown(view)).toEqual(NOTHING);
    });

    it('LS2 a word added to the line in the box does not take yesterday\u2019s line into today', async () => {
      const view = await open();
      await on(view, THU);
      await write(view, `${shown(view).line} Tired.`); // the box hands over all that stands in it
      await waitFor(() => expect(view.getByTestId('checkin-save')).toBeTruthy());
      await saved(view);
      expect(posted).toEqual([{ date: THU, notes: ' Tired.' }]);
    });

    it('LS3 the same mood as yesterday, tapped today, is an answer for today', async () => {
      const view = await open();
      await on(view, THU);
      await tap(view, 'Good');
      await waitFor(() => expect(view.getByTestId('checkin-save')).toBeTruthy());
      expect(shown(view).mood).toBe('Good');
      await saved(view);
      expect(posted).toEqual([{ date: THU, mood: 4 }]);
    });

    it('LS4 Update tapped on that page does not say "Check-in saved" over an empty new day', async () => {
      const view = await open();
      await on(view, THU);
      await save(view);
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
      expect({ posted, says: view.queryByText('Check-in saved') !== null, line: shown(view).line }).toEqual({ posted: [], says: false, line: '' });
    });
  });

  // The moment itself: the clock is past midnight, and the page has not been drawn since.
  describe('a tap on a page that is older than the clock', () => {
    beforeEach(() => { rows[WED] = stored(WED, FULL); });

    it('on an answer: it counts for the new day, also the same one as yesterday', async () => {
      const view = await open();
      mockDay = THU;
      await tap(view, 'Good');
      expect(shown(view)).toEqual({ ...NOTHING, mood: 'Good' });
      await saved(view);
      expect(posted).toEqual([{ date: THU, mood: 4 }]);
    });

    it('on Save: it belongs to the day that stands on the page, and leaves nothing on the new one', async () => {
      const view = await open();
      await tap(view, 'Great');
      mockDay = THU;
      await save(view);
      await waitFor(() => expect(posted).toEqual([{ date: WED, mood: 5, energy: 3, sleep_hours: 7, notes: 'A good day' }]));
      await waitFor(() => expect(shown(view)).toEqual(NOTHING));
      expect(button(view)).toBe('Save check-in');
      expect(client.getQueryData<Row>(['check-ins', 'day', WED])?.mood).toBe(5);
    });
  });

  it('when the new day cannot be read, what is not saved yet stays and can be saved; with nothing chosen the page says so', async () => {
    const view = await open();
    await write(view, 'Cannot sleep');
    mockList.mockRejectedValue(new Error('No connection'));
    await on(view, THU);
    await waitFor(() => expect(client.getQueryState(['check-ins', 'day', THU])?.status).toBe('error'));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); // and the page has heard of it
    expect(shown(view)).toEqual({ ...NOTHING, line: 'Cannot sleep' });
    await saved(view);
    expect(posted).toEqual([{ date: THU, notes: 'Cannot sleep' }]);
    mockDay = '2026-10-16';
    await act(async () => { [...front].forEach((say) => say('active')); });
    expect(await view.findByText("Today's check-in did not load. Check your connection, then try again.")).toBeTruthy();
    expect(view.queryByTestId('checkin-save')).toBeNull();
  });

  describe('at midnight, with the phone in the hand', () => {
    const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
    beforeEach(() => {
      jest.useFakeTimers({ now: new Date(2026, 9, 14, 23, 59, 30), doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
      mockDay = null;
      rows[WED] = stored(WED, FULL);
    });
    afterEach(() => { jest.useRealTimers(); });

    it('the page is the new day\u2019s as the day turns, without a tap', async () => {
      const view = await open();
      expect(shown(view)).toMatchObject({ mood: 'Good', line: 'A good day' });
      await pass(40_000);
      expect(shown(view)).toEqual(NOTHING);
      expect(view.queryByText(SAVED)).toBeNull();
      expect(button(view)).toBe('Save check-in');
    });

    it('the second midnight turns the page too, with the app in front all the time', async () => {
      const view = await open();
      await pass(40_000);
      await tap(view, 'Okay');
      await save(view);
      await pass(100);
      expect(shown(view)).toMatchObject({ mood: 'Okay' });
      await pass(24 * 3_600_000);
      expect(shown(view)).toEqual(NOTHING);
      expect(button(view)).toBe('Save check-in');
    });

    it('nothing is taken from under the finger: the same answers and the same box stand there before the new day is read, and a tap counts', async () => {
      let read!: () => void;
      const view = await open();
      mockList.mockImplementation(() => new Promise((done) => { read = () => done({ data: [] }); }));
      const [good, box] = [view.getByLabelText('Good'), view.getByPlaceholderText(LINE)];
      await pass(40_000);
      expect(mockList).toHaveBeenLastCalledWith(expect.objectContaining({ from: THU }));
      expect(view.getByLabelText('Good') === good).toBe(true);
      expect(view.getByPlaceholderText(LINE) === box).toBe(true);
      await tap(view, 'Good');
      expect(shown(view)).toEqual({ ...NOTHING, mood: 'Good' });
      await act(async () => { read(); });
      await pass(100);
      expect(shown(view)).toEqual({ ...NOTHING, mood: 'Good' });
      await save(view);
      await pass(100);
      expect(posted).toEqual([{ date: THU, mood: 4 }]);
    });

    it('no timer and no listener stays behind when the page is left', async () => {
      const view = await open();
      expect(front).toHaveLength(1);
      await pass(40_000);
      expect(front).toHaveLength(1);
      await view.unmount();
      expect(front).toEqual([]);
      await pass(5_000); // what was still under way in that moment
      expect(jest.getTimerCount()).toBe(0); // and nothing waits for the next midnight
    });
  });
});

it('two taps on Save are one check-in', async () => {
  let answer!: () => void;
  mockSave.mockImplementation((body: Sent) => new Promise((done) => { posted.push(body); answer = () => done(keep(body)); }));
  const view = await open();
  await write(view, 'Once');
  await save(view);
  await act(async () => { await new Promise((r) => setTimeout(r, 10)); }); // a finger is ten times slower
  await save(view);
  await act(async () => answer());
  await waitFor(() => expect(button(view)).toBe('Update check-in'));
  expect(posted).toEqual([{ date: WED, notes: 'Once' }]);
});

it('Roman\u2019s milestone line comes after a save with a line only', async () => {
  streak = { days: 7, milestone: 7 };
  const view = await open();
  await write(view, 'Day seven');
  await saved(view);
  expect(view.getByTestId('checkin-streak')).toBeTruthy();
  expect(shown(view)).toEqual({ ...NOTHING, line: 'Day seven' });
});
