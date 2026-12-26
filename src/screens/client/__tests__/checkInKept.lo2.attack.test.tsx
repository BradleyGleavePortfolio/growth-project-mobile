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
const yesterdays = (c: Card): Card => ({ ...c, sent_at: `${TUE}T07:00:00.000Z` });
const noons = (c: Card): Card => ({ ...c, sent_at: `${WED}T12:00:00.000Z` });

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

/** The page as the chat opens it (with the message's id) or as Home and the list of habits do; each call is a way in of its own, as in the app. */
const page = (ask?: string) => <QueryClientProvider client={client}><HabitsScreen initialTab="checkin" opening={{}} {...(ask ? { ask } : {})} /></QueryClientProvider>;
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
/** "Open today's check-in", from the calendar or tgp://checkin/today, over the page that is open: it names no message. */
async function link(view: View_) {
  await view.rerender(page());
  await waitFor(() => expect(view.getByTestId('checkin-save')).toBeTruthy());
  await still();
}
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
const seen = (view: View_, words: string) => view.queryByText(words) !== null;
const top = (view: View_) => all(view.getByTestId('checkin-masthead') as unknown as Node, /^Text$/).map(say).find((line) => /check-in/i.test(line));

const [MOOD, ENERGY, SLEEP, NOTE] = [
  ['How are you feeling?', ...MOOD_LABELS.slice(1)], ['How is your energy?', ...ENERGY_LABELS.slice(1)],
  ['Hours slept last night', '\u2014'], ['A line for Kim (optional)', '[Check-in notes]'],
];
const TODAYS = [...MOOD, ...ENERGY, ...SLEEP, ...NOTE];


const hold = () => { let go!: () => void; const p = new Promise<void>((done) => { go = done; }); return { p, go }; };
const loading = (view: View_) => view.queryByTestId('checkin-loading') !== null;
const nap = async (ms = 5) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
const WED_LINE = 'Saved Wed, Oct 14. Change anything and update.';
const wed = (own = [Q.scale]) => card('wed', own);
const tue = (own = [Q.scale]) => yesterdays(card('tue', own));

describe('LO2 round 1 cells again', () => {
  it('LO2 R1: two open with the same question: sent, the toast gone, a second save, a new visit, a second new visit', async () => {
    cards = [wed(), tue()];
    let view = await open();
    await tap(view, '4 of 5');
    await saved(view);
    await nap(2400);
    expect([seen(view, SAVED), chosen(view, '4 of 5'), button(view)]).toEqual([true, true, 'Update check-in']);
    await tap(view, 'Good');
    await saved(view, 2);
    expect(kept().map((k) => k.id)).toEqual(['wed']);
    for (let i = 0; i < 2; i += 1) {
      view = await reopen(view);
      expect([chosen(view, '4 of 5'), chosen(view, 'Good'), button(view)]).toEqual([true, true, 'Update check-in']);
      await save(view); await still();
      expect(kept().map((k) => k.id)).toEqual(['wed']);
    }
  });
  it('LO2 R2: the read of the questions fails over an answered check-in: no line, and Update goes to the same day', async () => {
    cards = [wed([Q.words])];
    rows[WED] = row(WED, { answers: answered(cards[0], { 'q-words': 'Late dinners' }) });
    mockAsk.mockRejectedValue(new Error('No connection'));
    const view = await open();
    expect([seen(view, FAILED), field(view, Q.words.text), button(view)]).toEqual([false, 'Late dinners', 'Update check-in']);
    await tap(view, 'Good');
    await saved(view);
    expect([posted[0].date, field(view, Q.words.text), button(view)]).toEqual([WED, 'Late dinners', 'Update check-in']);
  });
});

describe('LO2 over midnight', () => {
  it('LO2 M1: answered from Home with an older one open, the page left open; in the morning a new one came: its question, saved on Thursday, Wednesday untouched', async () => {
    cards = [wed(), tue([Q.yes])];
    const view = await open();
    await tap(view, '4 of 5');
    await saved(view);
    cards = [{ ...card('thu', [Q.words]), sent_at: `${THU}T07:00:00.000Z` }, ...cards];
    const before = JSON.stringify(rows[WED]);
    await on(THU);
    expect([seen(view, Q.words.text), seen(view, Q.yes.text), button(view)]).toEqual([true, false, 'Save check-in']);
    await write(view, Q.words.text, 'Slept well');
    await saved(view, 2);
    expect(posted[1]).toEqual({ date: THU, ask: { id: 'thu', own: [{ id: 'q-words', value: 'Slept well' }] } });
    expect([JSON.stringify(rows[WED]) === before, field(view, Q.words.text), button(view)]).toEqual([true, 'Slept well', 'Update check-in']);
  });
  it.each([['changed and put back', true], ['not touched', false]])('LO2 M2: from Home, answered on Wednesday, an own answer %s, nothing unsaved; on Thursday the page is the one of Thursday', async (_name, touched) => {
    cards = [wed()];
    rows[WED] = row(WED, { mood: 2, answers: answered(cards[0], { 'q-scale': 4 }) });
    const view = await open();
    if (touched) { await tap(view, '5 of 5'); await tap(view, '4 of 5'); await still(); }
    await on(THU);
    await tap(view, 'Great');
    await saved(view);
    expect([posted[0].date, rows[WED].mood]).toEqual([THU, 2]);
  });
  it('LO2 M3: an own answer not saved over midnight, then the mood, a failed save, the link: the page says Wednesday all the while, the save lands there, the next link is Thursday', async () => {
    cards = [wed([Q.words])];
    rows[WED] = row(WED, { mood: 2, answers: answered(cards[0], { 'q-words': 'Late' }) });
    const view = await open();
    await write(view, Q.words.text, 'Late dinners');
    await still();
    await on(THU);
    await tap(view, 'Great');
    expect(seen(view, WED_LINE)).toBe(true);
    mockSave.mockRejectedValueOnce(new Error('No connection'));
    await save(view); await still();
    await link(view);
    expect([seen(view, WED_LINE), field(view, Q.words.text), chosen(view, 'Great'), button(view)]).toEqual([true, 'Late dinners', true, 'Update check-in']);
    await saved(view);
    expect(posted).toEqual([{ date: WED, mood: 5, ask: { id: 'wed', own: [{ id: 'q-words', value: 'Late dinners' }] } }]);
    await nap(2400);
    expect([seen(view, WED_LINE), field(view, Q.words.text)]).toEqual([true, 'Late dinners']);
    await link(view);
    expect([seen(view, Q.words.text), chosen(view, 'Great'), button(view)]).toEqual([false, false, 'Save check-in']);
  });
  it('LO2 M4: the save is on its way as the day turns: the reply is not drawn as Thursday, and Thursday takes its own save', async () => {
    cards = [wed()];
    const view = await open();
    await tap(view, '4 of 5');
    const gate = hold();
    mockSave.mockImplementationOnce(async (body: Sent) => { await gate.p; posted.push(body); return keep(body); });
    await save(view); await nap();
    await on(THU).catch(() => undefined);
    await act(async () => { gate.go(); });
    await still();
    expect([posted[0].date, posted[0].ask?.id]).toEqual([WED, 'wed']);
    await tap(view, 'Great');
    await saved(view, 2);
    expect([posted[1].date, rows[WED].mood, rows[THU].mood]).toEqual([THU, null, 5]);
  });
});

describe('LO2 more cells', () => {
  it('LO2 L1: the link while the save is on its way keeps the page; it stands as sent; the next link opens today', async () => {
    cards = [card('m1', [Q.words], [])];
    const view = await open('m1');
    await write(view, Q.words.text, 'Late dinners');
    const gate = hold();
    mockSave.mockImplementationOnce(async (body: Sent) => { await gate.p; posted.push(body); return keep(body); });
    await save(view); await nap();
    await view.rerender(page()); await nap();
    expect(field(view, Q.words.text)).toBe('Late dinners');
    await act(async () => { gate.go(); });
    await still();
    expect([posted.length, field(view, Q.words.text), button(view)]).toEqual([1, 'Late dinners', 'Update check-in']);
    await link(view);
    expect([field(view, Q.words.text), seen(view, MOOD[0]), button(view)]).toEqual(['Late dinners', true, 'Update check-in']);
  });
  it('LO2 L2: three open; the newest answered from Home, then the oldest from its message; Home on a new visit: the middle one is older than the one answered from Home', async () => {
    const middle = { ...card('middle', [Q.yes]), sent_at: `${TUE}T12:00:00.000Z` };
    cards = [wed(), middle, tue([Q.words])];
    let view = await open();
    await tap(view, '4 of 5');
    await saved(view);
    view = await reopen(view, 'tue');
    await write(view, Q.words.text, 'Tuesday');
    await saved(view, 2);
    view = await reopen(view);
    expect([seen(view, Q.yes.text), button(view)]).toEqual([false, 'Update check-in']);
  });
  it('LO2 L3: the Home page stays with what it sent while the older one is answered from its message in another tab', async () => {
    cards = [wed(), tue([Q.words])];
    const view = await open();
    await tap(view, '4 of 5');
    await saved(view);
    keep({ date: WED, ask: { id: 'tue', own: [{ id: 'q-words', value: 'Tuesday' }] } });
    await wait();
    expect([chosen(view, '4 of 5'), seen(view, Q.words.text), button(view)]).toEqual([true, false, 'Update check-in']);
  });
});

describe('LO2 the reads: slow, failed, late', () => {
  it('LO2 S1: the read by id fails once, the client types to the answered one, then the second try says the open one is newer: nothing moves', async () => {
    client.setDefaultOptions({ queries: { retry: 2, retryDelay: 60 }, mutations: { retry: false, gcTime: Infinity } });
    cards = [noons(card('noon', [Q.yes])), wed([Q.words])];
    rows[WED] = row(WED, { answers: answered(cards[1], { 'q-words': 'Late' }) });
    let failedOnce = false;
    mockAsk.mockImplementation(async (message?: string) => { if (message && !failedOnce) { failedOnce = true; throw new Error('No connection'); } return asks(message); });
    const view = await render(page());
    await waitFor(() => expect(view.getByTestId('checkin-save')).toBeTruthy());
    expect([field(view, Q.words.text), seen(view, Q.yes.text)]).toEqual(['Late', false]);
    await write(view, Q.words.text, 'Late dinners');
    await write(view, 'Check-in notes', 'Knee sore');
    await nap(200); await still();
    expect([field(view, Q.words.text), field(view, 'Check-in notes'), seen(view, Q.yes.text)]).toEqual(['Late dinners', 'Knee sore', false]);
    await saved(view);
    expect(posted).toEqual([{ date: WED, notes: 'Knee sore', ask: { id: 'wed', own: [{ id: 'q-words', value: 'Late dinners' }] } }]);
  });
  it('LO2 S2: the questions did not load over an answered check-in; the client changes the own answer while the next read is slow: the form stays under the finger', async () => {
    cards = [wed([Q.words])];
    rows[WED] = row(WED, { answers: answered(cards[0], { 'q-words': 'Late' }) });
    mockAsk.mockRejectedValueOnce(new Error('No connection'));
    const view = await open();
    expect(field(view, Q.words.text)).toBe('Late');
    const gate = hold();
    mockAsk.mockImplementation(async (message?: string) => { await gate.p; return asks(message); });
    await write(view, Q.words.text, 'Late d');
    await nap();
    const during = loading(view);
    await act(async () => { gate.go(); });
    await still();
    expect(field(view, Q.words.text)).toBe('Late d'); // nothing typed is lost
    expect(during).toBe(false);
  });
  it('LO2 S3: the questions did not load, a note typed, Try again brings a newer one: the note stays, one save takes both, today', async () => {
    cards = [noons(card('noon', [Q.yes])), card('wed', [])];
    rows[WED] = row(WED, { mood: 4, answers: answered(cards[1], {}) });
    mockAsk.mockRejectedValueOnce(new Error('No connection'));
    const view = await open();
    await write(view, 'Check-in notes', 'Knee sore');
    const gate = hold();
    mockAsk.mockImplementation(async (message?: string) => { await gate.p; return asks(message); });
    await tap(view, 'Try again'); await nap();
    expect([loading(view), field(view, 'Check-in notes')]).toEqual([false, 'Knee sore']);
    await write(view, 'Check-in notes', 'Knee sore again');
    await act(async () => { gate.go(); });
    await still();
    expect([field(view, 'Check-in notes'), seen(view, Q.yes.text)]).toEqual(['Knee sore again', true]);
    await tap(view, 'No');
    await saved(view);
    expect(posted).toEqual([{ date: WED, mood: 4, notes: 'Knee sore again', ask: { id: 'noon', own: [{ id: 'q-yes', value: false }] } }]);
  });
  it('LO2 S4: both reads slow: the page waits, and nothing can be typed that another check-in then takes', async () => {
    cards = [noons(card('noon', [Q.yes])), wed()];
    rows[WED] = row(WED, { answers: answered(cards[1], { 'q-scale': 4 }) });
    const [one, two] = [hold(), hold()];
    mockAsk.mockImplementation(async (message?: string) => { await (message ? two.p : one.p); return asks(message); });
    const view = await render(page());
    await nap(20);
    const seenAt = [[loading(view), view.queryByTestId('checkin-save') === null]];
    await act(async () => { one.go(); }); await nap(20);
    seenAt.push([loading(view), view.queryByTestId('checkin-save') === null]);
    await act(async () => { two.go(); }); await still();
    expect([seenAt, seen(view, Q.yes.text), button(view)]).toEqual([[[true, true], [true, true]], true, 'Save check-in']);
  });
});
