// @ts-nocheck
/* eslint-disable */
/**
 * CHECKIN-KEPT-M, the client's side: the coach's own questions on the check-in page, and the answers to them. The real page
 * over the app's own hooks, beside a pretend server that asks and keeps by the server's rule (check-in-questions.ts and
 * check-ins.service.ts of the server): what a message asks stands on its card, an answer that is not sent stays as it is
 * kept, null takes it back, and answers sent for another day move there. The numbers are the points of the order.
 */
import React from 'react';
import { AccessibilityInfo, Alert, AppState, Dimensions, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockList = jest.fn();
const mockSave = jest.fn();
const mockAsk = jest.fn();
jest.mock('../../../services/api', () => ({
  habitsApi: { getAll: jest.fn(async () => ({ data: [] })), getLogs: jest.fn(async () => ({ data: [] })), logHabit: jest.fn(), create: jest.fn(), delete: jest.fn() },
  checkInsApi: { list: (...a: unknown[]) => mockList(...a), save: (...a: unknown[]) => mockSave(...a), ask: (...a: unknown[]) => mockAsk(...a) },
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, status: 'active', checking: false, confirmedActive: true, refreshEntitlement: jest.fn(), openPlans: jest.fn() }),
}));
const COACHED = { id: 'client-1', role: 'student', firstName: 'Maya', coach_id: 'coach-1' };
let mockUser: Record<string, unknown> = COACHED;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
let mockCoach = 'Kim Carter';
jest.mock('../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'coach-1', name: mockCoach }], isLoading: false }) }));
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

type Value = string | number | boolean | null;
type Question = { id: string; kind: string; text: string };
type Card = { id: string; piece: string; sent_at: string; ask: string[]; own: Question[] };
type Kept = { id: string; piece: string; at: string; own: Array<Question & { value: Value }> };
type Row = { id: string; date: string; mood: number | null; energy: number | null; sleep_hours: number | null; notes: string | null; answers: { asks: Kept[] } | null };
type Sent = { date: string; mood?: number; energy?: number; sleep_hours?: number; notes?: string | null; ask?: { id: string; own: Array<{ id: string; value: Value }> } };
const [TUE, WED, THU] = ['2026-10-13', '2026-10-14', '2026-10-15'];
const FOUR = ['mood', 'energy', 'sleep', 'note'];
const LINE = 'Anything worth noting about today';
const CHOOSE = 'Choose an answer or write a line first.';
const FAILED = "Kim's questions did not load.";
const SAVED = 'Saved for today. Change anything and update.';
const Q: Record<string, Question> = {
  words: { id: 'q-words', kind: 'words', text: 'What was hard this week?' },
  scale: { id: 'q-scale', kind: 'scale', text: 'How hungry were you?' },
  yes: { id: 'q-yes', kind: 'yes_no', text: 'Did you walk every day?' },
  number: { id: 'q-number', kind: 'number', text: 'What did you weigh today?' },
};
const card = (id: string, own: Question[], ask = FOUR): Card => ({ id, piece: `piece-${id}`, sent_at: `${WED}T07:00:00.000Z`, ask, own });

let cards: Card[]; // what the coach's messages ask, newest first
let rows: Record<string, Row>;
let posted: Sent[]; // each request as it leaves the phone
let client: QueryClient;
let front: Array<(state: string) => void>;
const row = (date: string, own: Partial<Row> = {}): Row => ({ id: date, date: `${date}T00:00:00.000Z`, mood: null, energy: null, sleep_hours: null, notes: null, answers: null, ...own });
const answered = (from: Card, values: Record<string, Value>): Row['answers'] => ({ asks: [{ id: from.id, piece: from.piece, at: `${WED}T08:00:00.000Z`, own: from.own.map((q) => ({ ...q, value: values[q.id] ?? null })) }] });
const kept = () => Object.values(rows).flatMap((r) => (r.answers?.asks ?? []).map((a) => ({ ...a, date: r.date.slice(0, 10) })));
const refused = (status: number, data: object) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } });
/** GET /check-ins/ask: the message's own check-in, else the newest one that nothing answers. */
function asks(message?: string) {
  const asked = message === undefined ? cards.find((c) => !kept().some((k) => k.id === c.id)) : cards.find((c) => c.id === message);
  if (message !== undefined && !asked) throw refused(404, { message: 'Check-in not found' });
  if (!asked) return { data: { ask: null } };
  const own = kept().find((k) => k.id === asked.id);
  return { data: { ask: { ...asked, own: asked.own.map((q) => ({ ...q, value: own?.own.find((a) => a.id === q.id)?.value ?? null })), date: own?.date ?? null } } };
}
/** POST /check-ins, whichever phone it comes from. */
function keep({ date, mood, energy, sleep_hours, notes, ask }: Sent) {
  const next = { ...(rows[date] ?? row(date)) };
  if (ask) {
    const asked = cards.find((c) => c.id === ask.id);
    if (!asked) throw refused(400, { error: 'Bad Request', code: 'CHECK_IN_ASK_UNKNOWN', message: 'This check-in has changed. Close it and open it again.' });
    const before = kept().find((k) => k.id === ask.id);
    if (!before || before.date === date || ask.own.length) {
      for (const r of Object.values(rows)) r.answers = r.answers && { asks: r.answers.asks.filter((a) => a.id !== ask.id) };
      const own = asked.own.map((q) => ({ ...q, value: [...ask.own, ...(before?.own ?? [])].find((a) => a.id === q.id)?.value ?? null }));
      next.answers = { asks: [...(rows[date]?.answers?.asks ?? []), { id: asked.id, piece: asked.piece, at: 'now', own }] };
    }
  }
  if (mood != null) next.mood = mood;
  if (energy != null) next.energy = energy;
  if (sleep_hours != null) next.sleep_hours = sleep_hours;
  if (notes !== undefined) next.notes = notes === null ? null : notes.trim();
  rows[date] = next;
  return { data: { ...next, streak: { days: 1, milestone: null } } };
}

beforeEach(() => {
  mockUser = COACHED;
  mockCoach = 'Kim Carter';
  mockDay = WED;
  [cards, rows, posted, front] = [[], {}, [], []];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((what: string, say: (state: string) => void) => {
    if (what === 'change') front.push(say);
    return { remove: () => { front = front.filter((one) => one !== say); } };
  }) as never);
  mockList.mockReset().mockImplementation(async ({ from }: { from: string }) => ({ data: rows[from] ? [rows[from]] : [] }));
  mockAsk.mockReset().mockImplementation(async (message?: string) => asks(message));
  mockSave.mockReset().mockImplementation(async (body: Sent) => { const sent = JSON.parse(JSON.stringify(body)) as Sent; posted.push(sent); return keep(sent); });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear().mockImplementation(() => undefined);
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false, gcTime: Infinity } } });
  Dimensions.set({ window: { width: 390, height: 844, scale: 3, fontScale: 1 } });
});
afterEach(() => { client.clear(); jest.restoreAllMocks(); });

/** The page as the chat opens it (with the message's id) or as Home and the list of habits do. */
const page = (ask?: string) => <QueryClientProvider client={client}><HabitsScreen initialTab="checkin" {...(ask ? { ask } : {})} /></QueryClientProvider>;
async function open(ask?: string) {
  const view = await render(page(ask));
  await waitFor(() => expect(view.getByTestId('checkin-save')).toBeTruthy());
  await still();
  return view;
}
type View_ = Awaited<ReturnType<typeof open>>;
/** Every request is answered and drawn. */
const still = async () => { await waitFor(() => expect(client.isFetching()).toBe(0)); await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function reopen(view: View_, ask?: string) { await view.unmount(); client.clear(); return open(ask); }
const wait = async () => { await act(async () => { await client.invalidateQueries({ queryKey: ['check-ins'] }); }); await still(); };
async function on(day: string) {
  mockDay = day;
  await act(async () => { [...front].forEach((say) => say('active')); });
  await still();
}
type Node = { type: string; props: Record<string, unknown>; children: Array<Node | string> | null };
const say = (node: Node | string): string => (typeof node === 'string' ? node : (node.children ?? []).map(say).join(''));
const all = (node: Node, type: RegExp): Node[] => [...(type.test(node.type) ? [node] : []), ...(node.children ?? []).flatMap((c) => (typeof c === 'string' ? [] : all(c, type)))];
/** Every line of the paper from the top, with the boxes by the name they are called aloud. */
const paper = (view: View_) => all(view.getByTestId('checkin-paper') as unknown as Node, /^(Text|TextInput)$/)
  .map((n) => (n.type === 'TextInput' ? `[${String(n.props.accessibilityLabel)}]` : say(n))).filter((line) => !/sees check-ins/.test(line));
const button = (view: View_) => view.getByTestId('checkin-save').props.accessibilityLabel;
const save = (view: View_) => fireEvent.press(view.getByTestId('checkin-save'));
async function saved(view: View_, count = 1) {
  await save(view);
  await waitFor(() => expect(posted).toHaveLength(count));
  await still();
}
const tap = (view: View_, label: string) => fireEvent.press(view.getByLabelText(label));
const write = (view: View_, label: string, words: string) => fireEvent.changeText(view.getByLabelText(label), words);
const chosen = (view: View_, label: string) => view.getByLabelText(label).props.accessibilityState.checked as boolean;
const field = (view: View_, label: string) => view.getByLabelText(label).props.value as string;
const top = (view: View_) => all(view.getByTestId('checkin-masthead') as unknown as Node, /^Text$/).map(say).find((line) => /check-in/i.test(line));

const [MOOD, ENERGY, SLEEP, NOTE] = [
  ['How are you feeling?', ...MOOD_LABELS.slice(1)], ['How is your energy?', ...ENERGY_LABELS.slice(1)],
  ['Hours slept last night', '\u2014'], ['A line for Kim (optional)', '[Check-in notes]'],
];
const TODAYS = [...MOOD, ...ENERGY, ...SLEEP, ...NOTE];

const SAME = { id: 'q-sleep', kind: 'scale', text: 'How hungry were you today?' };
/** The same check-in of a package, every day: the coach's message of yesterday was never answered, today's came this morning. */
const everyDay = () => { cards = [{ ...card('wed', [SAME]), piece: 'daily' }, { ...card('tue', [SAME]), piece: 'daily', sent_at: `${TUE}T07:00:00.000Z` }]; };
const seen = (view) => ({ lines: paper(view).slice(0, 4), button: button(view), four: view.queryByLabelText('4 of 5')?.props.accessibilityState.checked ?? null });
const log = (what, value) => process.stdout.write(`\nLOSEE ${what}: ${JSON.stringify(value)}\n`);

describe('B1: from Home, a check-in that comes every day and one day was missed', () => {
  it('B1a: after the save the answer stands as it was sent, and the button says Update check-in', async () => {
    everyDay();
    const view = await open();
    await tap(view, '4 of 5');
    await tap(view, 'Good');
    await saved(view);
    log('B1a after the save', { ...seen(view), posted, toast: !!view.queryByText('Check-in saved') });
    expect([chosen(view, '4 of 5'), button(view)]).toEqual([true, 'Update check-in']);
  });
  it('B1b: what the client reads once "Check-in saved" is gone, and what a second Save tells the coach', async () => {
    everyDay();
    const view = await open();
    await tap(view, '4 of 5');
    await saved(view);
    await act(async () => { await new Promise((r) => setTimeout(r, 2400)); });
    log('B1b the page 2.4 s after the save', seen(view));
    await tap(view, 'Good');
    await saved(view, 2);
    log('B1b sent by the second Save', posted[1]);
    log('B1b the day the coach reads', rows[WED].answers.asks.map((a) => [a.id, a.own.map((q) => [q.text, q.value])]));
    expect(rows[WED].answers.asks.map((a) => a.id)).toEqual(['wed']);
  });
  it('B1c: another question was open before it: the answer that was sent stands on the page', async () => {
    cards = [card('m2', [Q.words]), card('m1', [Q.yes])];
    const view = await open();
    await write(view, Q.words.text, 'Late dinners.');
    await saved(view);
    log('B1c after the save', { lines: paper(view).slice(0, 5), button: button(view) });
    expect([view.queryByLabelText(Q.words.text)?.props.value, button(view)]).toEqual(['Late dinners.', 'Update check-in']);
  });
  it('PIN from the chat the same two: the answer stands', async () => {
    everyDay();
    const view = await open('wed');
    await tap(view, '4 of 5');
    await saved(view);
    expect([chosen(view, '4 of 5'), button(view)]).toEqual([true, 'Update check-in']);
  });
});

describe('the limit: a page from Home over midnight', () => {
  const night = async () => {
    cards = [card('m1', [Q.words])];
    rows[WED] = row(WED, { mood: 4, answers: answered(cards[0], { 'q-words': 'Wednesday' }) });
    const view = await open();
    cards = [{ ...card('m2', [Q.yes]), sent_at: `${THU}T07:00:00.000Z` }, ...cards];
    return view;
  };
  it('L1: only the questions fail: the save lands on the new day, says nothing of a check-in, and the next read brings what is asked', async () => {
    const view = await night();
    mockAsk.mockRejectedValueOnce(new Error('No connection'));
    await on(THU);
    log('L1 the page of the new day', { lines: paper(view), button: button(view) });
    await tap(view, 'Good');
    await saved(view);
    log('L1 after the save', { posted, lines: paper(view).slice(0, 4), button: button(view) });
    expect(posted).toEqual([{ date: THU, mood: 4 }]);
    expect(rows[WED].mood).toBe(4);
    expect(view.getByText(Q.yes.text)).toBeTruthy();
  });
  it('L2: both reads fail: Try again brings the questions of the new day too', async () => {
    const view = await night();
    mockAsk.mockRejectedValueOnce(new Error('No connection'));
    mockList.mockRejectedValueOnce(new Error('No connection'));
    await on(THU);
    log('L2 the page', paper(view));
    const before = mockAsk.mock.calls.length;
    await tap(view, 'Try again');
    await still();
    log('L2 after Try again', { lines: paper(view).slice(0, 4), asked: mockAsk.mock.calls.length - before });
    expect(view.queryByText(Q.yes.text)).toBeTruthy();
  });
  it('L3: one that was open and not answered stays, and goes to the new day', async () => {
    cards = [card('m1', [Q.words])];
    const view = await open();
    mockAsk.mockRejectedValue(new Error('No connection'));
    await on(THU);
    await write(view, Q.words.text, 'Next morning');
    await still();
    await saved(view);
    log('L3 after the save, no read answers', { posted, lines: paper(view).slice(0, 4), button: button(view) });
    expect(posted).toEqual([{ date: THU, ask: { id: 'm1', own: [{ id: 'q-words', value: 'Next morning' }] } }]);
    expect([field(view, Q.words.text), button(view)]).toEqual(['Next morning', 'Update check-in']);
  });
});

describe('the questions were not read', () => {
  it('U1: from the chat: the coach is told nothing false, the check-in stays open, and the client is then asked', async () => {
    cards = [card('m1', [Q.yes], ['energy'])];
    mockAsk.mockRejectedValueOnce(new Error('No connection'));
    const view = await open('m1');
    await tap(view, 'Good');
    await saved(view);
    log('U1', { row: rows[WED], lines: paper(view).slice(0, 5), button: button(view) });
    expect(rows[WED].answers).toBeNull();
    expect(asks().data.ask.id).toBe('m1');
    expect(button(view)).toBe('Save check-in');
  });
  it('U2: from Home, with one answered this morning: one thing is said about the questions, not two', async () => {
    cards = [card('m1', [Q.words])];
    rows[WED] = row(WED, { mood: 4, answers: answered(cards[0], { 'q-words': 'The stairs' }) });
    mockAsk.mockRejectedValue(new Error('No connection'));
    const view = await open();
    log('U2', paper(view).slice(0, 6));
    expect(paper(view).filter((l) => l === FAILED || l === 'Kim asks')).toHaveLength(1);
  });
  it('U3: a check-in of yesterday, opened again: what was chosen while its questions were not read', async () => {
    cards = [card('m1', [Q.yes], ['mood'])];
    rows[TUE] = row(TUE, { mood: 2, answers: answered(cards[0], { 'q-yes': true }) });
    mockAsk.mockRejectedValueOnce(new Error('No connection'));
    const view = await open('m1');
    await tap(view, 'Great');
    await tap(view, 'Try again');
    await still();
    log('U3 the page', { lines: paper(view).slice(0, 5), great: chosen(view, 'Great'), button: button(view) });
    await saved(view);
    log('U3 sent', posted);
    expect(view.getByText(/^(Saved Tue|Check-in saved)/)).toBeTruthy();
  });
});

describe('answers at the edge', () => {
  it('E1: 1,000 letters with an emoji and line breaks go out whole', async () => {
    cards = [card('m1', [Q.words], [])];
    const view = await open('m1');
    const long = `${'Late dinners.\n'.repeat(71)}abcd\u{1F600}`; // 994 + 4 + 2
    await write(view, Q.words.text, long);
    await saved(view);
    expect([long.length, posted[0].ask.own[0].value === long]).toEqual([1000, true]);
  });
  it.each([['-0', 0], ['100000', 100000], ['-100000', -100000], ['.5', 0.5], ['72.', 72], ['007', 7]])('E2: %s goes out as %s', async (typed, value) => {
    cards = [card('m1', [Q.number], [])];
    const view = await open('m1');
    await write(view, Q.number.text, typed);
    await saved(view);
    expect(JSON.stringify(posted[0].ask.own)).toBe(JSON.stringify([{ id: 'q-number', value }]));
  });
  it('E3: only the daily four from Home: the question stands empty under Saved for today and can still be answered', async () => {
    cards = [card('m1', [Q.yes])];
    const view = await open();
    await tap(view, 'Good');
    await saved(view);
    expect([button(view), chosen(view, 'Yes'), chosen(view, 'No')]).toEqual(['Update check-in', false, false]);
    await tap(view, 'No');
    await saved(view, 2);
    expect(posted[1]).toEqual({ date: WED, mood: 4, ask: { id: 'm1', own: [{ id: 'q-yes', value: false }] } });
  });
  it('E4: no answer reaches a log line, on a save that fails and on one that works', async () => {
    const said_ = [];
    for (const how of ['log', 'info', 'warn', 'error', 'debug']) jest.spyOn(console, how).mockImplementation((...a) => { said_.push(a.map(String).join(' ')); });
    cards = [card('m1', [Q.words], ['note'])];
    const view = await open('m1');
    await write(view, Q.words.text, 'My knee gave way');
    await write(view, 'Check-in notes', 'Private line');
    mockSave.mockRejectedValueOnce(new Error('Network Error'));
    await save(view);
    await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
    await still();
    await saved(view);
    expect(said_.filter((l) => /knee|Private/.test(l))).toEqual([]);
    expect(JSON.stringify(Alert.alert.mock.calls)).not.toMatch(/knee|Private/);
  });
  it('E5: what is on its way when the page is left is not sent twice, and the page opened again shows it', async () => {
    cards = [card('m1', [Q.words], [])];
    let view = await open('m1');
    await write(view, Q.words.text, 'Sent as the train stopped');
    await save(view);
    await view.unmount();
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    view = await open('m1');
    expect([posted.length, field(view, Q.words.text), button(view)]).toEqual([1, 'Sent as the train stopped', 'Update check-in']);
  });
});
