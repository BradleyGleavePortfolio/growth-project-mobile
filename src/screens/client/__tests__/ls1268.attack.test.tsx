/**
 * CHECKIN-KEPT-M, the client's side: the coach's own questions on the check-in page, and the answers to them. The real page
 * over the app's own hooks, beside a pretend server that asks and keeps by the server's rule (check-in-questions.ts and
 * check-ins.service.ts of the server): what a message asks stands on its card, an answer that is not sent stays as it is
 * kept, null takes it back, and answers sent for another day move there. The numbers are the points of the order.
 */
import React from 'react';
import { AccessibilityInfo, Alert, AppState, Dimensions, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';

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


/** LS round 1: the attacks. */
describe('LS 1268', () => {
  it('A1 yesterday\u2019s check-in was answered from the chat and its page is still open: "Open today\u2019s check-in" (the calendar, the reminder) opens the check-in of today', async () => {
    cards = [card('m1', [Q.words], ['mood'])];
    const view = await open('m1');
    await write(view, Q.words.text, 'Wednesday');
    await tap(view, 'Bad');
    await saved(view);
    await on(THU); // the phone lay there over night
    await view.rerender(page()); // the link: Home, Habits, { initialTab: 'checkin' }; it names no message
    await still();
    const lines = paper(view);
    await tap(view, 'Great');
    await saved(view, 2);
    expect({ lines: lines.slice(0, 2), day: posted[1].date, wednesday: rows[WED].mood, thursday: rows[THU]?.mood }).toEqual({ lines: MOOD.slice(0, 2), day: THU, wednesday: 2, thursday: 5 });
  });

  it('A1b the same day: after a check-in of energy alone, "Open today\u2019s check-in" gives all four of today', async () => {
    cards = [card('m1', [Q.yes], ['energy'])];
    const view = await open('m1');
    await tap(view, 'No');
    await saved(view);
    await view.rerender(page());
    await still();
    expect(paper(view)).toEqual(expect.arrayContaining(TODAYS));
  });

  it('A2 from Home with two open check-ins that ask the same: after the save the answers stand as sent, and the button says Update check-in', async () => {
    cards = [card('day7', [Q.words, Q.yes]), card('day3', [Q.words, Q.yes])];
    const view = await open();
    await write(view, Q.words.text, 'Late dinners');
    await tap(view, 'No');
    await saved(view);
    expect({ words: field(view, Q.words.text), no: chosen(view, 'No'), button: button(view) }).toEqual({ words: 'Late dinners', no: true, button: 'Update check-in' });
  });

  it('A2b what the coach reads when the client types the vanished answer again', async () => {
    cards = [card('day7', [Q.words]), card('day3', [Q.words])];
    const view = await open();
    await write(view, Q.words.text, 'Late dinners');
    await saved(view);
    await write(view, Q.words.text, 'Late dinners');
    await saved(view, 2);
    expect(rows[WED].answers?.asks.map((a) => [a.id, a.own.map((q) => q.value)])).toEqual([['day7', ['Late dinners']]]);
  });

  it('A3 from Home, the coach takes the message away: the daily four can be saved by a second tap', async () => {
    cards = [card('m1', [Q.words], ['mood'])];
    const view = await open();
    await tap(view, 'Good');
    cards = [];
    await save(view);
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    await still();
    await save(view);
    await still();
    expect({ alerts: (Alert.alert as jest.Mock).mock.calls.length, mood: rows[WED]?.mood }).toEqual({ alerts: 1, mood: 4 });
  });

  it('A4 yesterday\u2019s check-in, its questions did not load: what is typed on the page of today is not saved on yesterday', async () => {
    cards = [card('m1', [Q.yes], ['mood'])];
    rows[TUE] = row(TUE, { mood: 1, answers: answered(cards[0], { 'q-yes': true }) });
    mockAsk.mockRejectedValueOnce(new Error('No connection'));
    const view = await open('m1');
    const before = paper(view).slice(0, 3);
    await tap(view, 'Great');
    await tap(view, 'Try again');
    await still();
    const after = paper(view).slice(0, 3);
    await saved(view);
    expect({ before, after, day: posted[0].date, tuesday: rows[TUE].mood, wednesday: rows[WED]?.mood }).toEqual({ before: [FAILED, 'Try again', MOOD[0]], after: expect.anything(), day: WED, tuesday: 1, wednesday: 5 });
  });

  it('A5 the limit: from Home over midnight, the read for the new day fails: the page says so', async () => {
    cards = [];
    const view = await open();
    cards = [card('m2', [Q.yes], [])]; // the coach\u2019s check-in of the new morning
    mockAsk.mockImplementation(async () => { throw new Error('No connection'); });
    await on(THU);
    const lines = paper(view).slice(0, 2);
    await tap(view, 'Good');
    await saved(view);
    expect(posted).toEqual([{ date: THU, mood: 4 }]);
    mockAsk.mockImplementation(async (message?: string) => asks(message));
    await wait();
    expect(paper(view)).toContain(Q.yes.text);
    expect(lines).toEqual([FAILED, 'Try again']);
  });

  it('A5b the limit with an open one of yesterday: the save lands on the new day, with its id', async () => {
    cards = [card('m1', [Q.yes], [])];
    const view = await open();
    mockAsk.mockImplementation(async () => { throw new Error('No connection'); });
    await on(THU);
    await tap(view, 'Yes');
    await tap(view, 'Good');
    await saved(view);
    expect(posted).toEqual([{ date: THU, mood: 4, ask: { id: 'm1', own: [{ id: 'q-yes', value: true }] } }]);
  });

  it('A5c the limit after a save whose re-read failed: the answered questions of yesterday do not stand open on the new day', async () => {
    cards = [card('m1', [Q.words, Q.yes], [])];
    const view = await open();
    await tap(view, 'Good'); // no own answer: the page is never read by the id
    mockAsk.mockImplementation(async () => { throw new Error('No connection'); });
    await saved(view);
    await on(THU);
    const lines = paper(view);
    await tap(view, 'Great');
    await saved(view, 2);
    expect({ first: lines[0], sent: posted[1], held: kept().map((k) => k.date) }).toEqual({ first: MOOD[0], sent: { date: THU, mood: 5 }, held: [WED] });
  });

  it('A6 from Home, answered from the chat this morning, the read fails: not both "did not load" and the questions', async () => {
    cards = [card('m1', [Q.yes], [])];
    rows[WED] = row(WED, { answers: answered(cards[0], { 'q-yes': true }) });
    mockAsk.mockRejectedValue(new Error('No connection'));
    const view = await open();
    expect([view.queryByText(FAILED) !== null, view.queryByText('Kim asks') !== null]).not.toEqual([true, true]);
  });

  it('A7 not read, saved from the chat: the check-in stays open for the next time, and the coach is told nothing about it', async () => {
    cards = [card('m1', [Q.yes], ['energy'])];
    mockAsk.mockRejectedValue(new Error('No connection'));
    const view = await open('m1');
    await tap(view, 'Good');
    await saved(view);
    expect([posted, rows[WED].answers, view.queryByText('Check-in saved') !== null]).toEqual([[{ date: WED, mood: 4 }], null, true]);
    mockAsk.mockReset().mockImplementation(async (message?: string) => asks(message));
    const home = await reopen(view);
    expect(paper(home).slice(0, 2)).toEqual(['Kim asks', Q.yes.text]);
  });

  it('A8 1,000 letters, with an emoji, lines and quotes: whole in the body, and whole when opened again', async () => {
    cards = [card('m1', [Q.words], [])];
    const words = `\u{1F600} "Two"\nlines ${'x'.repeat(1000)}`.slice(0, 1000);
    const view = await open('m1');
    await write(view, Q.words.text, words);
    await saved(view);
    expect(posted[0].ask?.own[0].value).toBe(words);
    expect(field(await reopen(view, 'm1'), Q.words.text)).toBe(words);
  });

  it('A9 no network at all when Save is tapped twice, and it comes back: one check-in goes out, with everything', async () => {
    cards = [card('m1', [Q.words], ['mood'])];
    const view = await open();
    await write(view, Q.words.text, 'The stairs');
    await act(async () => { onlineManager.setOnline(false); });
    await save(view);
    await save(view);
    expect([posted.length, view.queryByText('Check-in saved')]).toEqual([0, null]);
    await act(async () => { onlineManager.setOnline(true); });
    await waitFor(() => expect(posted.length).toBeGreaterThan(0));
    await still();
    expect(posted).toEqual([{ date: WED, ask: { id: 'm1', own: [{ id: 'q-words', value: 'The stairs' }] } }]);
  });

  it('A10 the client has another coach since this morning: the question of the coach before does not stand under "Kim asks"', async () => {
    rows[WED] = row(WED, { answers: answered(card('old', [Q.words]), { 'q-words': 'For Sam' }) });
    const view = await open();
    expect(view.queryByText(Q.words.text)).toBeNull();
  });

  it('A11 over midnight from the chat, typed daily answers of the new day over an answered one', async () => {
    cards = [card('m1', [Q.words], FOUR)];
    rows[WED] = row(WED, { mood: 2, answers: answered(cards[0], { 'q-words': 'Wednesday' }) });
    const view = await open('m1');
    await on(THU);
    expect(paper(view)[0]).toBe('Saved Wed, Oct 14. Change anything and update.');
  });

  it('A12 the first save of the day from Home, while the coach\u2019s next one arrives: each answer under its own question', async () => {
    cards = [card('m1', [Q.words])];
    const view = await open();
    await write(view, Q.words.text, 'For m1');
    let done!: () => void;
    mockSave.mockImplementationOnce((body: Sent) => new Promise((ok) => { posted.push(JSON.parse(JSON.stringify(body)) as Sent); done = () => ok(keep(posted[0])); }));
    await save(view);
    await waitFor(() => expect(posted).toHaveLength(1));
    cards = [card('m2', [Q.words]), ...cards];
    await wait();
    await write(view, Q.words.text, 'For m1, more');
    await act(async () => done());
    await still();
    expect(field(view, Q.words.text)).toBe('For m1, more');
    await saved(view, 2);
    expect(posted[1].ask).toEqual({ id: 'm1', own: [{ id: 'q-words', value: 'For m1, more' }] });
  });

  it('A13 a client without a coach who has none to be asked by: body and page to the letter', async () => {
    mockUser = { ...COACHED, coach_id: null };
    const view = await open();
    await tap(view, 'Good');
    await tap(view, 'Low');
    await tap(view, 'Increase sleep hours');
    await write(view, 'Check-in notes', 'ok');
    await saved(view);
    expect([mockAsk.mock.calls.length, posted]).toEqual([0, [{ date: WED, mood: 4, energy: 2, sleep_hours: 7, notes: 'ok' }]]);
  });

  it('A14 no answer goes to the console, whatever happens', async () => {
    const said: string[] = [];
    for (const how of ['log', 'warn', 'error', 'info', 'debug'] as const) jest.spyOn(console, how).mockImplementation((...a: unknown[]) => { said.push(a.map((x) => { try { return typeof x === 'string' ? x : JSON.stringify(x); } catch { return String(x); } }).join(' ')); });
    cards = [card('m1', [Q.words], ['mood'])];
    const view = await open('m1');
    await write(view, Q.words.text, 'SECRETWORDS');
    mockSave.mockRejectedValueOnce(refused(500, { message: 'x' }));
    await save(view);
    await still();
    await saved(view);
    expect(said.filter((line) => line.includes('SECRETWORDS'))).toEqual([]);
  });
});
