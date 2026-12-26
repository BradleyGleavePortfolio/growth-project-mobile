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

const ON_WED = 'Saved Wed, Oct 14. Change anything and update.';
const thurs = (c: Card): Card => ({ ...c, sent_at: `${THU}T09:00:00.000Z` });

describe('LS round 2: over midnight on the page from Home that stays open', () => {
  it('N1 the check-in of Wednesday was sent; on Thursday the coach asks anew and the client answers on the same page: it lands on Thursday and stands', async () => {
    cards = [card('wed', [Q.words])];
    const view = await open();
    await write(view, Q.words.text, 'Wednesday words');
    await saved(view);
    cards = [thurs(card('thu', [Q.yes, Q.scale])), ...cards];
    await on(THU);
    expect([seen(view, Q.yes.text), button(view)]).toEqual([true, 'Save check-in']);
    await tap(view, 'No');
    await still();
    expect([seen(view, Q.yes.text), seen(view, ON_WED), button(view)]).toEqual([true, false, 'Save check-in']);
    await tap(view, '4 of 5');
    await saved(view, 2);
    expect(posted[1]).toEqual({ date: THU, ask: { id: 'thu', own: [{ id: 'q-yes', value: false }, { id: 'q-scale', value: 4 }] } });
    expect([chosen(view, 'No'), chosen(view, '4 of 5'), button(view), rows[WED].answers?.asks.length]).toEqual([true, true, 'Update check-in', 1]);
  });

  it('N2 on Wednesday only the four of the day were saved, nothing asked; on Thursday the coach asks: what the client taps on the same page lands on Thursday', async () => {
    const view = await open();
    await tap(view, 'Bad');
    await saved(view);
    cards = [thurs(card('thu', [Q.yes]))];
    await on(THU);
    await tap(view, 'No');
    await still();
    expect([seen(view, Q.yes.text), seen(view, ON_WED)]).toEqual([true, false]);
    await tap(view, 'Great');
    await saved(view, 2);
    expect(posted[1]).toEqual({ date: THU, mood: 5, ask: { id: 'thu', own: [{ id: 'q-yes', value: false }] } });
    expect([rows[WED].mood, rows[THU].mood]).toEqual([2, 5]);
  });

  it('N2b the same, and what the client is told: after Great and the button, whose day is it', async () => {
    const view = await open();
    await tap(view, 'Bad');
    await saved(view);
    cards = [thurs(card('thu', [Q.yes]))];
    await on(THU);
    await tap(view, 'No');
    await still();
    await tap(view, 'Great');
    await save(view);
    await waitFor(() => expect(posted).toHaveLength(2));
    await still();
    expect({ sent: posted[1], toast: seen(view, 'Check-in saved'), wednesday: rows[WED].mood, thursday: rows[THU]?.mood ?? 'no row', question: seen(view, Q.yes.text) })
      .toEqual({ sent: { date: THU, mood: 5, ask: { id: 'thu', own: [{ id: 'q-yes', value: false }] } }, toast: true, wednesday: 2, thursday: 5, question: true });
  });

  it('N3 an older one is still open: on Thursday it is answered on the same page and lands on Thursday', async () => {
    cards = [card('wed', [Q.scale]), yesterdays(card('tue', [Q.words]))];
    const view = await open();
    await tap(view, '4 of 5');
    await saved(view);
    await on(THU);
    await write(view, Q.words.text, 'L');
    await still();
    expect([field(view, Q.words.text), seen(view, ON_WED)]).toEqual(['L', false]);
    await saved(view, 2);
    expect(posted[1]).toEqual({ date: THU, ask: { id: 'tue', own: [{ id: 'q-words', value: 'L' }] } });
  });

  it('N4 only looked at on Wednesday, the answers given before from the chat; on Thursday a new one is answered on the same page', async () => {
    cards = [card('wed', [Q.scale])];
    rows[WED] = row(WED, { mood: 4, answers: answered(cards[0], { 'q-scale': 4 }) });
    const view = await open();
    cards = [thurs(card('thu', [Q.yes])), ...cards];
    await on(THU);
    await tap(view, 'Yes');
    await still();
    await saved(view);
    expect(posted).toEqual([{ date: THU, ask: { id: 'thu', own: [{ id: 'q-yes', value: true }] } }]);
  });

  it('M1 the save is on its way when the day turns: it lands on Wednesday, what was typed meanwhile stays with that check-in and says its day', async () => {
    cards = [card('wed', [Q.words])];
    const view = await open();
    await write(view, Q.words.text, 'One');
    let done!: () => void;
    mockSave.mockImplementationOnce((body: Sent) => new Promise((ok) => { posted.push(JSON.parse(JSON.stringify(body)) as Sent); done = () => ok(keep(posted[0])); }));
    await save(view);
    await waitFor(() => expect(posted).toHaveLength(1));
    await write(view, Q.words.text, 'One and two');
    mockDay = THU;
    await act(async () => { [...front].forEach((say_) => say_('active')); });
    await act(async () => done());
    await still();
    expect([posted[0].date, field(view, Q.words.text), seen(view, ON_WED)]).toEqual([WED, 'One and two', true]);
    await saved(view, 2);
    expect(posted[1]).toEqual({ date: WED, ask: { id: 'wed', own: [{ id: 'q-words', value: 'One and two' }] } });
  });

  it('M2 one of the four, chosen and not saved, over the answered check-in from Home goes to the new day; Wednesday is not touched', async () => {
    cards = [card('wed', [Q.scale])];
    rows[WED] = row(WED, { mood: 4, answers: answered(cards[0], { 'q-scale': 4 }) });
    const view = await open();
    await tap(view, 'Great');
    await on(THU);
    expect([seen(view, ON_WED), chosen(view, 'Great'), button(view)]).toEqual([false, true, 'Save check-in']);
    await saved(view);
    expect([posted, rows[WED].mood]).toEqual([[{ date: THU, mood: 5 }], 4]);
  });

  it('M3 typed in a check-in from the chat on Wednesday, the link on Thursday: the words stay, land on Thursday, and the next link is the page of Thursday', async () => {
    cards = [card('m1', [Q.words], ['energy'])];
    const view = await open('m1');
    await write(view, Q.words.text, 'Late');
    await on(THU);
    await link(view);
    expect(field(view, Q.words.text)).toBe('Late');
    await saved(view);
    expect(posted).toEqual([{ date: THU, ask: { id: 'm1', own: [{ id: 'q-words', value: 'Late' }] } }]);
    await link(view);
    expect([field(view, Q.words.text), seen(view, SAVED), paper(view).includes('How are you feeling?')]).toEqual(['Late', true, true]);
  });
});

describe('LS round 2: the read that compares, slow or failed', () => {
  const both = () => {
    cards = [noons(card('noon', [Q.yes])), card('wed', [Q.scale])];
    rows[WED] = row(WED, { mood: 4, answers: answered(cards[1], { 'q-scale': 4 }) });
  };
  it('R1 it fails and a second try brings it after the client has typed: nothing swaps, nothing typed goes elsewhere', async () => {
    client.setDefaultOptions({ queries: { retry: 1, retryDelay: 40, staleTime: 30_000 }, mutations: { retry: false, gcTime: Infinity } });
    both();
    let failed = 0;
    mockAsk.mockImplementation(async (message?: string) => { if (message === 'wed' && !failed) { failed = 1; throw new Error('No connection'); } return asks(message); });
    const view = await render(page());
    await waitFor(() => expect(view.getByTestId('checkin-save')).toBeTruthy());
    await write(view, 'Check-in notes', 'Half a sent');
    await tap(view, '2 of 5');
    await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
    await still();
    expect([field(view, 'Check-in notes'), chosen(view, '2 of 5'), seen(view, Q.yes.text)]).toEqual(['Half a sent', true, false]);
    await saved(view);
    expect(posted).toEqual([{ date: WED, mood: 4, notes: 'Half a sent', ask: { id: 'wed', own: [{ id: 'q-scale', value: 2 }] } }]);
  });

  it('R2 the message of the one answered today was taken back: the answers of today stand and can be changed', async () => {
    both();
    mockAsk.mockImplementation(async (message?: string) => { if (message === 'wed') throw refused(404, {}); return asks(message); });
    const view = await open();
    expect([chosen(view, '4 of 5'), seen(view, Q.yes.text), button(view)]).toEqual([true, false, 'Update check-in']);
  });

  it('R3 while the two are compared on an open page the client answers the one that stands: it stays, whatever the read says', async () => {
    cards = [card('wed', [Q.scale]), yesterdays(card('tue', [Q.words]))];
    const view = await open('wed'); // from the chat first, so that Home finds an open older one later
    await view.unmount();
    client.clear();
    cards = [yesterdays(card('tue', [Q.words])), card('wed', [Q.scale])];
    const home = await open();
    expect(seen(home, Q.words.text)).toBe(true);
    keep({ date: WED, ask: { id: 'wed', own: [{ id: 'q-scale', value: 4 }] } });
    let compared!: () => void;
    mockAsk.mockImplementation((message?: string) => (message === 'wed' ? new Promise((done) => { compared = () => done(asks(message)); }) : Promise.resolve(asks(message))));
    await act(async () => { await client.invalidateQueries({ queryKey: ['check-ins'] }); await new Promise((r) => setTimeout(r, 5)); });
    await write(home, Q.words.text, 'Typed now');
    await act(async () => { compared(); await new Promise((r) => setTimeout(r, 5)); });
    expect(field(home, Q.words.text)).toBe('Typed now');
    await saved(home);
    expect(posted).toEqual([{ date: WED, ask: { id: 'tue', own: [{ id: 'q-words', value: 'Typed now' }] } }]);
  });

  it('R4 the questions did not load, the answers of today stand: the first letter leaves the form on the page', async () => {
    cards = [card('wed', [Q.words])];
    rows[WED] = row(WED, { answers: answered(cards[0], { 'q-words': 'Stairs' }) });
    mockAsk.mockRejectedValueOnce(new Error('No connection')).mockImplementation(() => new Promise(() => undefined));
    const view = await open();
    expect(field(view, Q.words.text)).toBe('Stairs');
    await write(view, Q.words.text, 'Stairs a');
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect([!!view.queryByTestId('checkin-loading'), view.queryByLabelText(Q.words.text)?.props.value]).toEqual([false, 'Stairs a']);
  });
});

describe('LS round 2: the ways in', () => {
  it('W1 today is answered from Home, then the older one from its message: the page from Home that is open stays as it was sent, and a save there says nothing about the other', async () => {
    cards = [card('wed', [Q.scale]), yesterdays(card('tue', [Q.words]))];
    const view = await open();
    await tap(view, '4 of 5');
    await saved(view);
    keep({ date: WED, ask: { id: 'tue', own: [{ id: 'q-words', value: 'From its message' }] } });
    await wait();
    expect([chosen(view, '4 of 5'), seen(view, Q.words.text), button(view)]).toEqual([true, false, 'Update check-in']);
    await tap(view, 'Good');
    await saved(view, 2);
    expect(posted[1]).toEqual({ date: WED, mood: 4 });
    expect(rows[WED].answers?.asks.map((a) => a.id).sort()).toEqual(['tue', 'wed']);
  });

  it('W2 the link while the save is on its way: the page stays as sent, and the next link opens today', async () => {
    cards = [card('m1', [Q.words], ['energy'])];
    const view = await open('m1');
    await write(view, Q.words.text, 'One');
    let done!: () => void;
    mockSave.mockImplementationOnce((body: Sent) => new Promise((ok) => { posted.push(JSON.parse(JSON.stringify(body)) as Sent); done = () => ok(keep(posted[0])); }));
    await save(view);
    await waitFor(() => expect(posted).toHaveLength(1));
    await view.rerender(page());
    await act(async () => done());
    await still();
    expect([field(view, Q.words.text), button(view), paper(view).includes('How are you feeling?')]).toEqual(['One', 'Update check-in', false]);
    await link(view);
    expect([field(view, Q.words.text), paper(view).includes('How are you feeling?')]).toEqual(['One', true]);
  });

  it('W3 a number that is no number yet is something typed: the link keeps it', async () => {
    cards = [card('m1', [Q.number], [])];
    const view = await open('m1');
    await write(view, Q.number.text, '-');
    await link(view);
    expect([field(view, Q.number.text), paper(view).includes('How are you feeling?')]).toEqual(['-', false]);
  });

  it('W4 a client without a coach: the link and a day later, the body and the reads are as on main', async () => {
    mockUser = { ...COACHED, coach_id: null };
    const view = await open();
    await tap(view, 'Good');
    await saved(view);
    await link(view);
    expect(button(view)).toBe('Update check-in');
    await on(THU);
    await tap(view, 'Low');
    await saved(view, 2);
    expect([posted, mockAsk.mock.calls.length]).toEqual([[{ date: WED, mood: 4 }, { date: THU, energy: 2 }], 0]);
  });

  it('W5 the save fails, then the link: what was typed stays, and the second tap sends it once', async () => {
    cards = [card('m1', [Q.words, Q.yes], ['mood'])];
    const view = await open('m1');
    await write(view, Q.words.text, 'Stairs');
    await tap(view, 'No');
    mockSave.mockRejectedValueOnce(new Error('Network Error'));
    await save(view);
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    await link(view);
    expect([field(view, Q.words.text), chosen(view, 'No'), button(view)]).toEqual(['Stairs', true, 'Save check-in']);
    await saved(view);
    expect(posted).toEqual([{ date: WED, ask: { id: 'm1', own: [{ id: 'q-words', value: 'Stairs' }, { id: 'q-yes', value: false }] } }]);
  });
});
