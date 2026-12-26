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
import HabitsScreen from '../HabitsScreenFix';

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

describe('10: opened from the chat, the page asks what that check-in asks', () => {
  it("10: the coach's own first under \"Kim asks\", then only what the coach picked, and the top says Check-in for Kim", async () => {
    cards = [card('m2', [Q.yes]), card('m1', [Q.words, Q.scale], ['energy', 'note'])];
    const view = await open('m1');
    expect(mockAsk.mock.calls).toEqual([['m1']]);
    expect(paper(view)).toEqual(['Kim asks', Q.words.text, `[${Q.words.text}]`, Q.scale.text, '1', '2', '3', '4', '5', '1 is low, 5 is high', ...ENERGY, ...NOTE]);
    expect(view.getByText('Kim asks').props.accessibilityRole).toBe('header');
    expect(top(view)).toBe('Check-in for Kim');
  });

  it.each<[string, Card, string[], string]>([
    ['only own questions', card('m1', [Q.yes], []), ['Kim asks', Q.yes.text, 'Yes', 'No'], 'Check-in for Kim'],
    ['nothing own, two of the four', card('m1', [], ['sleep', 'mood']), [...MOOD, ...SLEEP], 'Check-in for Kim'],
    ['the daily four alone: the page of every day', card('m1', []), TODAYS, 'Daily check-in for Kim'],
    ['nothing this app can draw: the page of every day', card('m1', [{ id: 'q', kind: 'photo', text: 'A photo of your plate' }], []), TODAYS, 'Daily check-in for Kim'],
  ])('10: %s', async (_name, asked, lines, title) => {
    cards = [asked];
    const view = await open('m1');
    expect(paper(view)).toEqual(lines);
    expect(top(view)).toBe(title);
  });

  it('10: what the page does not ask it does not send, also when it stands on that day already', async () => {
    cards = [card('m1', [Q.yes], ['energy'])];
    rows[WED] = row(WED, { mood: 4, energy: 2, notes: 'Slept badly' });
    const view = await open('m1');
    expect(chosen(view, 'Low')).toBe(true); // the day's own answer to what is asked again
    expect([button(view), view.queryByText(SAVED)]).toEqual(['Save check-in', null]); // this check-in is not answered yet
    await tap(view, 'Yes');
    await saved(view);
    expect(posted).toEqual([{ date: WED, energy: 2, ask: { id: 'm1', own: [{ id: 'q-yes', value: true }] } }]);
    expect(rows[WED]).toMatchObject({ mood: 4, notes: 'Slept badly' });
  });

  it('10: another check-in is a page of its own, with nothing of the first one on it', async () => {
    cards = [card('m1', [Q.words]), card('m2', [Q.words, Q.yes])];
    const view = await open('m1');
    await write(view, Q.words.text, 'For the first one');
    await tap(view, 'Good');
    await view.rerender(page('m2'));
    await waitFor(() => expect(view.getByText(Q.yes.text)).toBeTruthy());
    expect([field(view, Q.words.text), chosen(view, 'Good')]).toEqual(['', false]);
  });

  it('10: a link to the check-in of today over it names no message: the page stays on its own, with what was typed', async () => {
    cards = [card('m1', [Q.words], [])];
    const view = await open('m1');
    await write(view, Q.words.text, 'Still here');
    await view.rerender(page());
    await still();
    expect(field(view, Q.words.text)).toBe('Still here');
    await saved(view);
    expect(posted).toEqual([{ date: WED, ask: { id: 'm1', own: [{ id: 'q-words', value: 'Still here' }] } }]);
  });

  it('10: the same message again keeps the page, with what was typed', async () => {
    cards = [card('m1', [Q.words], [])];
    const view = await open('m1');
    await write(view, Q.words.text, 'Still here');
    await view.rerender(page('m1'));
    await still();
    expect(field(view, Q.words.text)).toBe('Still here');
  });

  it('10: no coach name to say: Your coach asks', async () => {
    mockCoach = 'kim@example.org';
    cards = [card('m1', [Q.yes], ['mood'])];
    const view = await open('m1');
    expect([paper(view)[0], top(view)]).toEqual(['Your coach asks', 'Check-in']);
  });
});

describe('11: opened from Home or the list of habits, the page is the one of today', () => {
  it('11: with a check-in open: its own questions first, the daily four all there; a save sends its id with nothing of its own', async () => {
    cards = [card('m1', [Q.yes], ['energy'])];
    const view = await open();
    expect(mockAsk.mock.calls).toEqual([[undefined]]);
    expect(paper(view)).toEqual(['Kim asks', Q.yes.text, 'Yes', 'No', ...TODAYS]);
    await tap(view, 'Good');
    await saved(view);
    expect(posted).toEqual([{ date: WED, mood: 4, ask: { id: 'm1', own: [] } }]);
    expect(button(view)).toBe('Update check-in');
  });

  it('11: with an own answer: that one, by its id', async () => {
    cards = [card('m1', [Q.yes, Q.scale], ['energy'])];
    const view = await open();
    await tap(view, '4 of 5');
    await saved(view);
    expect(posted).toEqual([{ date: WED, ask: { id: 'm1', own: [{ id: 'q-scale', value: 4 }] } }]);
  });

  it('11: an open check-in with nothing own changes nothing on the page, and is answered by the save', async () => {
    cards = [card('m1', [], ['mood'])];
    const view = await open();
    expect([paper(view), top(view)]).toEqual([TODAYS, 'Daily check-in for Kim']);
    await tap(view, 'Low');
    await saved(view);
    expect(posted).toEqual([{ date: WED, energy: 2, ask: { id: 'm1', own: [] } }]);
  });

  it.each<[string, Record<string, unknown>]>([['nothing open', COACHED], ['no coach', { ...COACHED, coach_id: null }]])('11: %s: the page and the request of every day', async (name, user) => {
    mockUser = user;
    const view = await open();
    expect(mockAsk).toHaveBeenCalledTimes(name === 'no coach' ? 0 : 1);
    expect(paper(view)).toEqual(name === 'no coach' ? [...TODAYS.slice(0, -2), 'Notes', '[Check-in notes]'] : TODAYS);
    await tap(view, 'Good');
    await saved(view);
    expect(posted).toEqual([{ date: WED, mood: 4 }]);
  });

  it('11: answered from the chat this morning, the question and its answer stand here too; it is sent only when it changes', async () => {
    cards = [card('m1', [Q.words, Q.yes], ['energy'])];
    rows[WED] = row(WED, { energy: 3, answers: answered(cards[0], { 'q-words': 'The stairs' }) });
    const view = await open();
    expect(paper(view).slice(0, 6)).toEqual([SAVED, 'Kim asks', Q.words.text, `[${Q.words.text}]`, Q.yes.text, 'Yes']);
    expect([field(view, Q.words.text), button(view)]).toEqual(['The stairs', 'Update check-in']);
    await tap(view, 'Good');
    await saved(view);
    await tap(view, 'No');
    await still();
    await saved(view, 2);
    expect(posted).toEqual([{ date: WED, mood: 4, energy: 3 }, { date: WED, mood: 4, energy: 3, ask: { id: 'm1', own: [{ id: 'q-yes', value: false }] } }]);
    expect([field(view, Q.words.text), chosen(view, 'No')]).toEqual(['The stairs', true]);
  });
});

describe('12: each kind of question', () => {
  const every = () => { cards = [card('m1', [Q.words, Q.scale, Q.yes, Q.number], [])]; return open('m1'); };

  it('12: nothing is chosen before the client chooses; words take 1,000 letters, a number has the number pad', async () => {
    const view = await every();
    expect(view.getAllByRole('radio').map((r) => [r.props.accessibilityLabel, r.props.accessibilityState.checked])).toEqual(
      ['1 of 5', '2 of 5', '3 of 5', '4 of 5', '5 of 5', 'Yes', 'No'].map((label) => [label, false]));
    expect(view.getByLabelText(Q.words.text).props).toMatchObject({ value: '', multiline: true, maxLength: 1000 });
    expect(StyleSheet.flatten(view.getByLabelText(Q.words.text).props.style)).not.toHaveProperty('height'); // it grows
    expect(view.getByLabelText(Q.number.text).props).toMatchObject({ value: '', keyboardType: 'decimal-pad' });
  });

  it('12: a second tap on a chosen answer takes it away, and a tap on another one moves it', async () => {
    const view = await every();
    for (const label of ['2 of 5', '4 of 5', 'Yes', 'No']) await tap(view, label);
    expect(['2 of 5', '4 of 5', 'Yes', 'No'].map((label) => chosen(view, label))).toEqual([false, true, false, true]);
    for (const label of ['4 of 5', 'No']) await tap(view, label);
    expect(view.getAllByRole('radio').some((r) => r.props.accessibilityState.checked)).toBe(false);
    await save(view);
    expect(view.getByText(CHOOSE)).toBeTruthy();
    expect(posted).toEqual([]);
  });

  it.each<[string, (v: View_) => unknown, { id: string; value: Value }]>([
    ['words', (v) => write(v, Q.words.text, ' Late dinners. '), { id: 'q-words', value: 'Late dinners.' }],
    ['1 of 5', (v) => tap(v, '1 of 5'), { id: 'q-scale', value: 1 }],
    ['Yes', (v) => tap(v, 'Yes'), { id: 'q-yes', value: true }],
    ['No is an answer', (v) => tap(v, 'No'), { id: 'q-yes', value: false }],
    ['0 is an answer', (v) => write(v, Q.number.text, '0'), { id: 'q-number', value: 0 }],
    ['a number with decimals', (v) => write(v, Q.number.text, '182.35'), { id: 'q-number', value: 182.35 }],
    ['a comma from the pad of another country', (v) => write(v, Q.number.text, '82,5'), { id: 'q-number', value: 82.5 }],
    ['under zero, by the minus beside the pad', async (v) => { await write(v, Q.number.text, '4'); await tap(v, 'Minus'); }, { id: 'q-number', value: -4 }],
    ['the minus tapped twice', async (v) => { await tap(v, 'Minus'); await write(v, Q.number.text, `${field(v, Q.number.text)}7`); await tap(v, 'Minus'); }, { id: 'q-number', value: 7 }],
  ])('12: %s goes out as it was chosen, and stands when the page is opened again', async (_name, answer, sent) => {
    const view = await every();
    await answer(view);
    await saved(view);
    expect(posted).toEqual([{ date: WED, ask: { id: 'm1', own: [sent] } }]);
    const again = await reopen(view, 'm1');
    const now = { words: field(again, Q.words.text), number: field(again, Q.number.text), marked: again.getAllByRole('radio').filter((r) => r.props.accessibilityState.checked).map((r) => r.props.accessibilityLabel) };
    const { value } = sent;
    expect(now).toEqual({
      words: typeof value === 'string' ? value : '', number: sent.id === 'q-number' ? String(value) : '',
      marked: typeof value === 'boolean' ? [value ? 'Yes' : 'No'] : sent.id === 'q-scale' ? [`${String(value)} of 5`] : [],
    });
  });

  it.each(['-', '.', '1.234', '1,000', '100001', '-100001', '12 kg', '1e3', '--4'])('12: "%s" is no number: it says so under the field, sends nothing, and is quiet again once it is one', async (typed) => {
    const view = await every();
    await tap(view, 'Yes');
    await write(view, Q.number.text, typed);
    expect(view.queryByText('Enter a number.')).toBeNull(); // not while it is being typed for the first time
    await save(view);
    expect(view.getByText('Enter a number.').props.accessibilityLiveRegion).toBe('polite');
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('Enter a number.');
    expect(posted).toEqual([]);
    await write(view, Q.number.text, '12');
    expect(view.queryByText('Enter a number.')).toBeNull();
    await saved(view);
    expect(posted[0].ask?.own).toEqual([{ id: 'q-yes', value: true }, { id: 'q-number', value: 12 }]);
  });

  it('12: it says so too when the client goes on to another field', async () => {
    const view = await every();
    await write(view, Q.number.text, '-');
    await fireEvent(view.getByLabelText(Q.number.text), 'blur');
    expect(view.getByText('Enter a number.')).toBeTruthy();
    await write(view, Q.number.text, '');
    expect(view.queryByText('Enter a number.')).toBeNull();
  });
});

describe('13: what a save sends', () => {
  it('13: nothing at all: the line of every day; one own answer is enough', async () => {
    cards = [card('m1', [Q.words], ['mood'])];
    const view = await open('m1');
    await write(view, Q.words.text, '  \n');
    await save(view);
    expect(view.getByText(CHOOSE)).toBeTruthy();
    expect(posted).toEqual([]);
    await write(view, Q.words.text, 'S');
    expect(view.queryByText(CHOOSE)).toBeNull();
    await saved(view);
    expect(posted).toEqual([{ date: WED, ask: { id: 'm1', own: [{ id: 'q-words', value: 'S' }] } }]);
  });

  it('13: answered yesterday, it is changed there: only what changed, never a question that was not touched', async () => {
    cards = [card('m1', [Q.words, Q.scale, Q.yes, Q.number], ['mood'])];
    rows[TUE] = row(TUE, { mood: 2, answers: answered(cards[0], { 'q-words': 'The stairs', 'q-scale': 2, 'q-yes': false }) });
    rows[WED] = row(WED, { mood: 5 });
    const view = await open('m1');
    expect([chosen(view, 'Bad'), chosen(view, 'Great'), chosen(view, '2 of 5'), chosen(view, 'No'), field(view, Q.words.text)]).toEqual([true, false, true, true, 'The stairs']);
    expect(view.getByText('Saved Tue, Oct 13. Change anything and update.')).toBeTruthy();
    expect(view.queryByText(/Last check-in/)).toBeNull();
    await tap(view, '3 of 5');
    await tap(view, 'No'); // taken back
    await write(view, Q.words.text, 'The stairs '); // the same words
    await saved(view);
    expect(posted).toEqual([{ date: TUE, mood: 2, ask: { id: 'm1', own: [{ id: 'q-scale', value: 3 }, { id: 'q-yes', value: null }] } }]);
    expect(rows[WED]).toEqual(row(WED, { mood: 5 }));
    expect(kept()).toMatchObject([{ id: 'm1', date: TUE, own: [{ value: 'The stairs' }, { value: 3 }, { value: null }, { value: null }] }]);
    expect([chosen(view, 'No'), chosen(view, '3 of 5')]).toEqual([false, true]);
  });

  it('13: the only answer taken back is something to save', async () => {
    cards = [card('m1', [Q.words], [])];
    rows[WED] = row(WED, { answers: answered(cards[0], { 'q-words': 'Please forget this' }) });
    const view = await open('m1');
    await write(view, Q.words.text, '');
    await saved(view);
    expect(posted).toEqual([{ date: WED, ask: { id: 'm1', own: [{ id: 'q-words', value: null }] } }]);
    await save(view);
    expect(view.getByText(CHOOSE)).toBeTruthy();
    expect(posted).toHaveLength(1);
  });

  it('13: two quick taps on Save send one check-in', async () => {
    cards = [card('m1', [Q.yes], [])];
    let answer!: () => void;
    mockSave.mockImplementation((body: Sent) => { posted.push(body); return new Promise((done) => { answer = () => done(keep(body)); }); });
    const view = await open('m1');
    await tap(view, 'Yes');
    await save(view);
    await save(view);
    await act(async () => answer());
    await still();
    expect([posted.length, button(view)]).toEqual([1, 'Update check-in']);
  });
});

it('14: after the save: Check-in saved, Update check-in, and the answers stand as they were sent', async () => {
  cards = [card('m1', [Q.words, Q.yes], ['energy'])];
  const view = await open('m1');
  await write(view, Q.words.text, 'Late dinners.');
  await tap(view, 'No');
  await tap(view, 'High');
  expect(button(view)).toBe('Save check-in');
  mockAsk.mockRejectedValue(new Error('No connection')); // the page stands on the answer of the save alone
  mockList.mockRejectedValue(new Error('No connection'));
  await saved(view);
  expect(view.getByText('Check-in saved')).toBeTruthy();
  expect([button(view), field(view, Q.words.text), chosen(view, 'No'), chosen(view, 'High')]).toEqual(['Update check-in', 'Late dinners.', true, true]);
  expect(view.queryByText(FAILED)).toBeNull();
  await saved(view, 2); // nothing changed: no own answer goes out again
  expect(posted[1]).toEqual({ date: WED, energy: 4, ask: { id: 'm1', own: [] } });
});

describe('15: the questions did not load', () => {
  it.each([['from the chat', 'm1'], ['from Home', undefined]])('15: %s the page of today is there and can be saved without an ask; Try again brings them, and what was chosen stays', async (_name, ask) => {
    cards = [card('m1', [Q.yes], ['energy'])];
    mockAsk.mockRejectedValueOnce(new Error('No connection'));
    const view = await open(ask);
    expect(paper(view)).toEqual([FAILED, 'Try again', ...TODAYS]);
    await tap(view, 'Good');
    await saved(view);
    expect(posted).toEqual([{ date: WED, mood: 4 }]); // the day that holds the answers is not known: nothing is said about them
    await waitFor(() => expect(view.getByText(Q.yes.text)).toBeTruthy()); // the save reads them again as well
    expect(view.queryByText(FAILED)).toBeNull();
  });

  it('15: Try again asks again and leaves the page standing meanwhile; an unsaved answer stays, also to what is not asked', async () => {
    cards = [card('m1', [Q.yes], ['energy'])];
    mockAsk.mockRejectedValueOnce(new Error('No connection'));
    const view = await open('m1');
    await tap(view, 'Good');
    await write(view, 'Check-in notes', 'Typed before');
    let answer!: () => void;
    mockAsk.mockImplementationOnce(() => new Promise((done) => { answer = () => done(asks('m1')); }));
    await tap(view, 'Try again');
    await waitFor(() => expect(view.getByLabelText('Try again').props.accessibilityState.disabled).toBe(true));
    expect([view.queryByTestId('checkin-loading'), chosen(view, 'Good')]).toEqual([null, true]);
    await act(async () => answer());
    await still();
    expect(paper(view)).toEqual(['Kim asks', Q.yes.text, 'Yes', 'No', ...MOOD, ...ENERGY, ...NOTE]);
    expect([chosen(view, 'Good'), view.getByPlaceholderText(LINE).props.value]).toEqual([true, 'Typed before']);
    await saved(view);
    expect(posted).toEqual([{ date: WED, mood: 4, notes: 'Typed before', ask: { id: 'm1', own: [] } }]);
  });

  it('15: the day did not load either: one line for the page, and its Try again reads both', async () => {
    cards = [card('m1', [Q.yes], [])];
    mockAsk.mockRejectedValueOnce(new Error('No connection'));
    mockList.mockRejectedValueOnce(new Error('No connection'));
    const view = await render(page('m1'));
    await waitFor(() => expect(view.getByTestId('checkin-error')).toBeTruthy());
    await still();
    expect(view.queryByText(FAILED)).toBeNull();
    await tap(view, 'Try again');
    await still();
    expect(paper(view)).toEqual(['Kim asks', Q.yes.text, 'Yes', 'No']);
  });

  it('15: a message that asks nothing any more (404) is no failure: the page of today, no line, no ask', async () => {
    const view = await open('gone');
    expect([paper(view), top(view)]).toEqual([TODAYS, 'Daily check-in for Kim']);
    await tap(view, 'Good');
    await saved(view);
    expect(posted).toEqual([{ date: WED, mood: 4 }]);
  });

  it('15: a check-in the server does not know any more: its own sentence, and what was typed stays', async () => {
    cards = [card('m1', [Q.words], ['mood'])];
    const view = await open('m1');
    await write(view, Q.words.text, 'Keep me');
    await tap(view, 'Bad');
    const [gone] = cards.splice(0);
    mockAsk.mockImplementation(async () => { cards = [gone]; const read = asks('m1'); cards = []; return read; });
    await save(view);
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith("Couldn't save check-in", 'This check-in has changed. Close it and open it again.'));
    await still();
    expect([field(view, Q.words.text), chosen(view, 'Bad'), button(view)]).toEqual(['Keep me', true, 'Save check-in']);
  });
});

describe('16: what is typed and not saved stays', () => {
  it('16: when the page is read again, and what another phone answered comes in beside it', async () => {
    cards = [card('m1', [Q.words, Q.scale, Q.yes], [])];
    const view = await open('m1');
    await write(view, Q.words.text, 'Half a sent');
    await tap(view, '2 of 5');
    keep({ date: WED, ask: { id: 'm1', own: [{ id: 'q-words', value: 'From the other phone' }, { id: 'q-yes', value: true }] } });
    await wait();
    expect([field(view, Q.words.text), chosen(view, '2 of 5'), chosen(view, 'Yes')]).toEqual(['Half a sent', true, true]);
    await saved(view);
    expect(posted).toEqual([{ date: WED, ask: { id: 'm1', own: [{ id: 'q-words', value: 'Half a sent' }, { id: 'q-scale', value: 2 }] } }]);
  });

  it('16: when it is changed while the save is on its way', async () => {
    cards = [card('m1', [Q.words, Q.yes], [])];
    const view = await open('m1');
    await write(view, Q.words.text, 'One');
    let done!: () => void;
    mockSave.mockImplementationOnce((body: Sent) => new Promise((ok) => { posted.push(JSON.parse(JSON.stringify(body)) as Sent); done = () => ok(keep(posted[0])); }));
    await save(view);
    await waitFor(() => expect(posted).toHaveLength(1));
    await write(view, Q.words.text, 'One and two');
    await tap(view, 'No');
    await act(async () => done());
    await still();
    expect([field(view, Q.words.text), chosen(view, 'No')]).toEqual(['One and two', true]);
    await saved(view, 2);
    expect(posted[1].ask?.own).toEqual([{ id: 'q-words', value: 'One and two' }, { id: 'q-yes', value: false }]);
  });

  it('16: from Home, when the coach sends a newer check-in: the one being answered stays until the page is opened anew', async () => {
    cards = [card('m1', [Q.words])];
    const view = await open();
    await write(view, Q.words.text, 'For the first');
    cards = [noons(card('m2', [Q.yes])), ...cards];
    await wait();
    expect([field(view, Q.words.text), seen(view, Q.yes.text)]).toEqual(['For the first', false]);
    await saved(view);
    expect(posted).toEqual([{ date: WED, ask: { id: 'm1', own: [{ id: 'q-words', value: 'For the first' }] } }]);
    expect([field(view, Q.words.text), button(view), seen(view, Q.yes.text)]).toEqual(['For the first', 'Update check-in', false]);
    const again = await reopen(view);
    expect([paper(again).slice(0, 4), button(again)]).toEqual([['Kim asks', Q.yes.text, 'Yes', 'No'], 'Save check-in']);
  });

  it.each([['from the chat', 'm1'], ['from Home', undefined]])('16: over midnight, %s: an answer that was not saved goes to the new day', async (_name, ask) => {
    cards = [card('m1', [Q.words], ['mood'])];
    const view = await open(ask);
    await write(view, Q.words.text, 'Late thought');
    await on(THU);
    expect(field(view, Q.words.text)).toBe('Late thought');
    await saved(view);
    expect(posted).toEqual([{ date: THU, ask: { id: 'm1', own: [{ id: 'q-words', value: 'Late thought' }] } }]);
  });

  it('16: over midnight an answered one stays on its own day in the chat, and Home is the page of the new day', async () => {
    cards = [card('m1', [Q.words], ['mood'])];
    rows[WED] = row(WED, { mood: 4, answers: answered(cards[0], { 'q-words': 'Wednesday' }) });
    const view = await open('m1');
    await on(THU);
    expect([field(view, Q.words.text), chosen(view, 'Good')]).toEqual(['Wednesday', true]);
    await saved(view);
    expect(posted).toEqual([{ date: WED, mood: 4, ask: { id: 'm1', own: [] } }]);
    mockDay = WED;
    const home = await reopen(view);
    await on(THU);
    expect([home.queryByText(Q.words.text), chosen(home, 'Good'), button(home)]).toEqual([null, false, 'Save check-in']);
  });

  it('11: over midnight from Home the check-in of yesterday is over, also when the read for the new day fails: nothing more goes to yesterday', async () => {
    cards = [card('m1', [Q.words], ['mood'])];
    rows[WED] = row(WED, { mood: 4, answers: answered(cards[0], { 'q-words': 'Wednesday' }) });
    const view = await open();
    await write(view, Q.words.text, 'Wednesday, late');
    await still(); // read by its id now, with the day that holds it
    mockAsk.mockImplementation(async () => { throw new Error('No connection'); });
    await saved(view);
    expect([posted[0].date, field(view, Q.words.text)]).toEqual([WED, 'Wednesday, late']);
    await on(THU);
    expect([view.queryByText(Q.words.text), chosen(view, 'Good'), button(view)]).toEqual([null, false, 'Save check-in']);
    await tap(view, 'Good');
    await saved(view, 2);
    expect(posted[1]).toEqual({ date: THU, mood: 4 });
  });
});

// AUDIT LO and LS round 1: a save lands on the day the page shows, and answers just sent stay on the page as they were sent.
describe('fix 1: from Home, more than one check-in of the coach', () => {
  const two = () => { cards = [card('wed', [Q.scale]), yesterdays(card('tue', [Q.scale, Q.words]))]; };

  it('fix 1: an older open one never takes the place of the one answered today, also on a new visit; it is answered from its message', async () => {
    two();
    let view = await open();
    await tap(view, '4 of 5');
    await saved(view);
    view = await reopen(view);
    expect([chosen(view, '4 of 5'), seen(view, Q.words.text), button(view), seen(view, SAVED)]).toEqual([true, false, 'Update check-in', true]);
    await tap(view, 'Good');
    await saved(view, 2);
    expect(posted[1]).toEqual({ date: WED, mood: 4 }); // nothing is said about the older one
    view = await reopen(view, 'tue');
    expect([field(view, Q.words.text), chosen(view, '4 of 5'), button(view)]).toEqual(['', false, 'Save check-in']);
  });

  it('fix 1: the one answered today had nothing of the coach\'s own: the older one stays away all the same', async () => {
    cards = [card('wed', [], ['mood']), yesterdays(card('tue', [Q.yes]))];
    const view = await open();
    await tap(view, 'Good');
    await saved(view);
    expect([paper(view).slice(1), button(view)]).toEqual([TODAYS, 'Update check-in']);
    const again = await reopen(view);
    expect([paper(again), button(again)]).toEqual([[SAVED, ...TODAYS], 'Update check-in']);
  });

  it('fix 1: a newer one is asked on a new visit, and after its save it stands with its answer', async () => {
    cards = [noons(card('noon', [Q.yes])), card('wed', [Q.scale])];
    rows[WED] = row(WED, { mood: 4, answers: answered(cards[1], { 'q-scale': 4 }) });
    const view = await open();
    expect([paper(view).slice(0, 2), chosen(view, 'Good'), button(view)]).toEqual([['Kim asks', Q.yes.text], true, 'Save check-in']);
    await tap(view, 'No');
    await saved(view);
    expect(posted).toEqual([{ date: WED, mood: 4, ask: { id: 'noon', own: [{ id: 'q-yes', value: false }] } }]);
    expect([chosen(view, 'No'), seen(view, Q.scale.text), button(view)]).toEqual([true, false, 'Update check-in']);
  });

  it('fix 1: which of the two is newer did not load: the answers of today stand', async () => {
    cards = [noons(card('noon', [Q.yes])), card('wed', [Q.scale])];
    rows[WED] = row(WED, { answers: answered(cards[1], { 'q-scale': 4 }) });
    mockAsk.mockImplementation(async (message?: string) => { if (message) throw new Error('No connection'); return asks(); });
    const view = await open();
    expect([chosen(view, '4 of 5'), seen(view, Q.yes.text), button(view)]).toEqual([true, false, 'Update check-in']);
  });

  it('fix 1: the same when it was answered on another phone while the page stood open with an older one', async () => {
    const [last, noon, first] = [{ ...card('last', [Q.words]), sent_at: `${WED}T14:00:00.000Z` }, noons(card('noon', [Q.yes])), card('wed', [Q.scale])];
    cards = [noon, first];
    rows[WED] = row(WED, { answers: answered(first, { 'q-scale': 4 }) });
    const view = await open();
    expect(seen(view, Q.yes.text)).toBe(true);
    cards = [last, noon, first];
    keep({ date: WED, ask: { id: 'last', own: [{ id: 'q-words', value: 'From the other phone' }] } });
    mockAsk.mockImplementation(async (message?: string) => { if (message) throw new Error('No connection'); return asks(); });
    await wait();
    expect([seen(view, Q.yes.text), seen(view, Q.words.text), button(view)]).toEqual([false, true, 'Update check-in']);
  });

  it('fix 1: the form stays under the finger when the page reads again that another phone answered', async () => {
    cards = [noons(card('noon', [Q.yes])), card('wed', [Q.scale])];
    const view = await open();
    await write(view, 'Check-in notes', 'Half a sent');
    keep({ date: WED, ask: { id: 'wed', own: [{ id: 'q-scale', value: 4 }] } });
    mockAsk.mockImplementation((message?: string) => (message ? new Promise(() => undefined) : Promise.resolve(asks())));
    await act(async () => { await client.invalidateQueries({ queryKey: ['check-ins'] }); await new Promise((r) => setTimeout(r, 5)); });
    expect([!!view.queryByTestId('checkin-loading'), paper(view).slice(0, 2), field(view, 'Check-in notes')]).toEqual([false, ['Kim asks', Q.yes.text], 'Half a sent']);
  });

  it('fix 1: an own answer that is not saved keeps its check-in, also when another phone answers a newer one', async () => {
    cards = [card('wed', [Q.words])];
    const view = await open();
    await write(view, Q.words.text, 'Late dinners');
    cards = [noons(card('noon', [Q.yes])), ...cards];
    keep({ date: WED, ask: { id: 'noon', own: [{ id: 'q-yes', value: true }] } });
    await wait();
    expect([field(view, Q.words.text), button(view)]).toEqual(['Late dinners', 'Save check-in']);
    await saved(view);
    expect(posted).toEqual([{ date: WED, ask: { id: 'wed', own: [{ id: 'q-words', value: 'Late dinners' }] } }]);
  });

  it('fix 1: past midnight an own answer that is not saved goes to the day on which another phone answered the same check-in', async () => {
    cards = [card('wed', [Q.words])];
    const view = await open();
    await write(view, Q.words.text, 'Late dinners');
    keep({ date: WED, mood: 2, ask: { id: 'wed', own: [{ id: 'q-words', value: 'From the other phone' }] } });
    await on(THU);
    await wait();
    expect([field(view, Q.words.text), seen(view, 'Saved Wed, Oct 14. Change anything and update.')]).toEqual(['Late dinners', true]);
    await saved(view);
    expect(posted).toEqual([{ date: WED, mood: 2, ask: { id: 'wed', own: [{ id: 'q-words', value: 'Late dinners' }] } }]);
  });

  it('fix 1: two answered today, the last with nothing of the coach\'s own: the answers of the other stay in sight', async () => {
    cards = [noons(card('noon', [])), card('wed', [Q.scale])];
    rows[WED] = row(WED, { answers: { asks: [...answered(cards[1], { 'q-scale': 4 })!.asks, ...answered(cards[0], {})!.asks] } });
    const view = await open();
    expect([chosen(view, '4 of 5'), button(view)]).toEqual([true, 'Update check-in']);
  });

  it('fix 1: nothing stands on the page that goes away again while the two are compared', async () => {
    two();
    rows[WED] = row(WED, { answers: answered(cards[0], { 'q-scale': 4 }) });
    let compared!: () => void;
    mockAsk.mockImplementation((message?: string) => (message ? new Promise((done) => { compared = () => done(asks(message)); }) : Promise.resolve(asks())));
    const view = await render(page());
    await waitFor(() => expect(mockAsk).toHaveBeenCalledWith('wed'));
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect([!!view.queryByTestId('checkin-loading'), seen(view, Q.words.text)]).toEqual([true, false]);
    await act(async () => compared());
    await still();
    expect([chosen(view, '4 of 5'), button(view)]).toEqual([true, 'Update check-in']);
  });

  it('fix 1: a newer one that comes while the answers of today stand on the open page waits for the next visit', async () => {
    cards = [card('wed', [Q.scale])];
    rows[WED] = row(WED, { answers: answered(cards[0], { 'q-scale': 4 }) });
    const view = await open();
    cards = [noons(card('noon', [Q.yes])), ...cards];
    await wait();
    expect([chosen(view, '4 of 5'), seen(view, Q.yes.text), button(view)]).toEqual([true, false, 'Update check-in']);
    const again = await reopen(view);
    expect([paper(again).slice(0, 2), button(again)]).toEqual([['Kim asks', Q.yes.text], 'Save check-in']);
  });

  it('fix 1: the day was saved with nothing asked: a check-in that comes after it waits for the next visit too', async () => {
    const view = await open();
    await tap(view, 'Good');
    cards = [card('noon', [Q.yes])];
    await saved(view);
    expect([posted, chosen(view, 'Good'), seen(view, Q.yes.text), button(view)]).toEqual([[{ date: WED, mood: 4 }], true, false, 'Update check-in']);
    const again = await reopen(view);
    expect([paper(again).slice(0, 2), button(again)]).toEqual([['Kim asks', Q.yes.text], 'Save check-in']);
  });

  it.each([['read', false], ['not read', true]])('fix 1: past midnight an answer of yesterday that was changed and not saved lands on yesterday, and stands there as sent (its questions %s)', async (_name, offline) => {
    cards = [card('wed', [Q.words]), yesterdays(card('tue', [Q.yes]))];
    rows[WED] = row(WED, { mood: 4, answers: answered(cards[0], { 'q-words': 'Wednesday' }) });
    const view = await open();
    if (offline) mockAsk.mockRejectedValue(new Error('No connection'));
    await write(view, Q.words.text, 'Wednesday, late');
    await still();
    await on(THU);
    expect([field(view, Q.words.text), seen(view, 'Saved Wed, Oct 14. Change anything and update.')]).toEqual(['Wednesday, late', true]);
    await saved(view);
    expect(posted).toEqual([{ date: WED, mood: 4, ask: { id: 'wed', own: [{ id: 'q-words', value: 'Wednesday, late' }] } }]);
    expect([field(view, Q.words.text), chosen(view, 'Good'), button(view)]).toEqual(['Wednesday, late', true, 'Update check-in']);
    await link(view);
    expect([seen(view, Q.words.text), chosen(view, 'Good'), button(view)]).toEqual([false, false, 'Save check-in']); // Thursday's page
  });
});

describe('fix 2: "Open today\'s check-in" over a page that is open', () => {
  it('fix 2: over a check-in from the chat, answered the same day, it opens the page of today with all four of the day', async () => {
    cards = [card('m1', [Q.words], ['energy'])];
    const view = await open('m1');
    await write(view, Q.words.text, 'Late dinners');
    await tap(view, 'Low');
    await saved(view);
    await link(view);
    expect([paper(view), top(view)]).toEqual([[SAVED, 'Kim asks', Q.words.text, `[${Q.words.text}]`, ...TODAYS], 'Check-in for Kim']);
    expect([field(view, Q.words.text), chosen(view, 'Low'), button(view)]).toEqual(['Late dinners', true, 'Update check-in']);
  });

  it('fix 2: over one that is not answered, with nothing typed or typed and taken away again, it opens the page of today', async () => {
    cards = [card('m1', [Q.words], ['note'])];
    const view = await open('m1');
    for (const box of [Q.words.text, 'Check-in notes']) for (const words of ['Half a sent', '']) await write(view, box, words);
    await link(view);
    expect(paper(view)).toEqual(['Kim asks', Q.words.text, `[${Q.words.text}]`, ...TODAYS]);
  });

  it.each<[string, (v: View_) => unknown, (v: View_) => unknown, object]>([
    ['an own answer', (v) => write(v, Q.words.text, 'Wednesday, late'), (v) => field(v, Q.words.text) === 'Wednesday, late', { date: WED, energy: 2, ask: { id: 'm1', own: [{ id: 'q-words', value: 'Wednesday, late' }] } }],
    ['one of the four', (v) => tap(v, 'High'), (v) => chosen(v, 'High'), { date: WED, energy: 4, ask: { id: 'm1', own: [] } }],
  ])('fix 2: %s that is not saved keeps yesterday\'s check-in, which says its day and takes the save; the next link opens today', async (_name, answer, stands, sent) => {
    cards = [card('m1', [Q.words], ['energy'])];
    rows[WED] = row(WED, { energy: 2, answers: answered(cards[0], { 'q-words': 'Wednesday' }) });
    mockDay = THU;
    const view = await open('m1');
    await answer(view);
    await link(view);
    expect([stands(view), seen(view, 'Saved Wed, Oct 14. Change anything and update.')]).toEqual([true, true]);
    await saved(view);
    expect([posted, stands(view), button(view)]).toEqual([[sent], true, 'Update check-in']);
    await link(view);
    expect([paper(view), button(view)]).toEqual([TODAYS, 'Save check-in']);
    await tap(view, 'Great');
    await saved(view, 2);
    expect([posted[1], rows[WED].mood]).toEqual([{ date: THU, mood: 5 }, null]);
  });

  it.each([['right after it read', false], ['after a read of it that failed', true]])('fix 2: over the page from Home, %s, it is a new visit: a newer check-in is asked', async (_name, failed) => {
    client.setDefaultOptions({ ...client.getDefaultOptions(), queries: { retry: false, staleTime: 30_000 } }); // as in the app
    cards = [card('m1', [Q.scale])];
    const view = await open();
    await tap(view, '4 of 5');
    await saved(view);
    if (failed) {
      mockAsk.mockRejectedValueOnce(new Error('No connection'));
      await wait();
    }
    cards = [noons(card('m2', [Q.yes])), ...cards];
    await link(view);
    expect([paper(view).slice(0, 2), button(view)]).toEqual([['Kim asks', Q.yes.text], 'Save check-in']);
  });
});

describe('fix 3 and 4: a read that failed', () => {
  it('fix 3: "did not load" never stands over questions with their answers', async () => {
    cards = [card('m1', [Q.scale])];
    rows[WED] = row(WED, { answers: answered(cards[0], { 'q-scale': 4 }) });
    mockAsk.mockRejectedValue(new Error('No connection'));
    const view = await open();
    expect([seen(view, FAILED), chosen(view, '4 of 5'), button(view)]).toEqual([false, true, 'Update check-in']);
  });

  it('fix 3: with nothing of the coach\'s own on the page it stands, and Try again brings a newer check-in', async () => {
    cards = [noons(card('m2', [Q.yes])), card('m1', [])];
    rows[WED] = row(WED, { mood: 4, answers: answered(cards[1], {}) });
    mockAsk.mockRejectedValueOnce(new Error('No connection'));
    const view = await open();
    expect(paper(view)).toEqual([SAVED, FAILED, 'Try again', ...TODAYS]);
    await tap(view, 'Try again');
    await still();
    expect(paper(view).slice(0, 2)).toEqual(['Kim asks', Q.yes.text]);
  });

  it.each([['from the chat', 'm1'], ['from Home', undefined]])('fix 4: %s, the row of the new day did not load: an own answer that is not saved stays in sight', async (_name, ask) => {
    cards = [card('m1', [Q.words], [])];
    const view = await open(ask);
    await write(view, Q.words.text, 'Late thought');
    mockList.mockRejectedValue(new Error('No connection'));
    await on(THU);
    expect([!!view.queryByTestId('checkin-error'), field(view, Q.words.text)]).toEqual([false, 'Late thought']);
  });
});

describe('what a day can bring', () => {
  it('two check-ins answered one after the other on one day: the day holds both, and each opens with its own', async () => {
    cards = [card('m2', [Q.yes], []), card('m1', [Q.words], ['energy'])];
    let view = await open('m1');
    await write(view, Q.words.text, 'Late dinners');
    await saved(view);
    view = await reopen(view, 'm2');
    expect([paper(view), button(view)]).toEqual([['Kim asks', Q.yes.text, 'Yes', 'No'], 'Save check-in']);
    await tap(view, 'No');
    await saved(view, 2);
    expect(rows[WED].answers?.asks.map((a) => [a.id, a.own.map((q) => q.value)])).toEqual([['m1', ['Late dinners']], ['m2', [false]]]);
    view = await reopen(view, 'm1');
    expect([field(view, Q.words.text), button(view), view.queryByText(Q.yes.text)]).toEqual(['Late dinners', 'Update check-in', null]);
  });

  it('the coach asks something else while the page is open: the new questions stand, what still fits stays and is sent, the rest is not', async () => {
    cards = [card('m1', [Q.words, Q.yes], ['energy'])];
    const view = await open('m1');
    await write(view, Q.words.text, 'The stairs');
    await tap(view, 'Yes');
    cards = [card('m1', [Q.scale, Q.words], ['mood'])];
    await wait();
    expect(paper(view)).toEqual(['Kim asks', Q.scale.text, '1', '2', '3', '4', '5', '1 is low, 5 is high', Q.words.text, `[${Q.words.text}]`, ...MOOD]);
    await saved(view);
    expect(posted).toEqual([{ date: WED, ask: { id: 'm1', own: [{ id: 'q-words', value: 'The stairs' }] } }]);
  });

  it('no connection at the save: it is said once, everything typed stays, and the next tap sends all of it', async () => {
    cards = [card('m1', [Q.words, Q.number], ['mood'])];
    const view = await open('m1');
    await write(view, Q.words.text, 'The stairs');
    await write(view, Q.number.text, '-0,5');
    await tap(view, 'Good');
    mockSave.mockRejectedValueOnce(new Error('Network Error'));
    await save(view);
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    await still();
    expect([field(view, Q.words.text), field(view, Q.number.text), chosen(view, 'Good'), button(view)]).toEqual(['The stairs', '-0,5', true, 'Save check-in']);
    await saved(view);
    expect(posted).toEqual([{ date: WED, mood: 4, ask: { id: 'm1', own: [{ id: 'q-words', value: 'The stairs' }, { id: 'q-number', value: -0.5 }] } }]);
  });

  it.skip('ten questions of 200 letters at 320 wide with text at 200 percent: each stands whole over its own field, none over another', async () => {
    const ask = 'Which part of the week was the hardest for you to keep up, and what would have made it easier for you to go on? '.repeat(2).slice(0, 196);
    const ten = Array.from({ length: 10 }, (_, i) => ({ ...[Q.words, Q.scale, Q.yes, Q.number][i % 4], id: `q${i}`, text: `${ask} ${i}` }));
    await act(async () => Dimensions.set({ window: { width: 320, height: 568, scale: 2, fontScale: 2 } }));
    cards = [card('m1', ten, [])];
    const view = await open('m1');
    const laid = onPhone([view.toJSON() as unknown as Part], { width: 320, height: 568 - 128, fontScale: 2 }).filter((p) => p.part.type === 'Text' && String(p.part.children?.[0]).startsWith(ask));
    expect(laid.map((p) => String(p.part.children?.[0]).slice(-1))).toEqual(ten.map((_, i) => String(i)));
    laid.forEach((p, i) => { if (i) expect(p.y).toBeGreaterThanOrEqual(laid[i - 1].y + laid[i - 1].height + 44); });
    await write(view, ten[8].text, 'Easier');
    await saved(view);
    expect(posted).toEqual([{ date: WED, ask: { id: 'm1', own: [{ id: 'q8', value: 'Easier' }] } }]);
  });
});

// The page between the phone's back bar and its tab bar.
describe.skip('10 and 12: on the glass', () => {
  const LONG = `${'Which part of the week was the hardest for you to keep up, and what would have made it easier? '.repeat(3)}`.slice(0, 200);
  it.each([[320, 568], [360, 640], [375, 667], [390, 844]])('on %i by %i with text at 100, 130 and 200 percent nothing is cut, every answer is 44 or more, and the five stand in one row', async (width, height) => {
    const off: string[] = [];
    for (const fontScale of [1, 1.3, 2]) {
      await act(async () => Dimensions.set({ window: { width, height, scale: 3, fontScale } }));
      cards = [card('m1', [{ ...Q.words, text: LONG }, Q.scale, Q.yes, { ...Q.number, text: LONG.slice(0, 199) }])];
      const view = await open('m1');
      await write(view, LONG.slice(0, 199), '-');
      await save(view);
      const laid = onPhone([view.toJSON() as unknown as Part], { width, height: height - 128, fontScale });
      const at = (label: string) => laid.find((p) => p.part.props.accessibilityLabel === label) ?? laid.find((p) => p.part.type === 'Text' && p.part.children?.[0] === label);
      const scale = [1, 2, 3, 4, 5].map((n) => at(`${n} of 5`));
      const touch = [...scale, at('Yes'), at('No'), at('Minus'), at(LONG.slice(0, 199))];
      const words = [at('Kim asks'), at('1 is low, 5 is high'), at('Enter a number.'), at(Q.scale.text)];
      if (new Set(scale.map((p) => p?.y)).size !== 1) off.push(`${fontScale}: the five turn`);
      const [wide, end] = [scale.map((p) => p?.width ?? 0), (p?: { x: number; width: number }) => (p ? p.x + p.width : 0)];
      if (Math.max(...wide) - Math.min(...wide) > 1 || Math.abs(end(scale[4]) - end(at('No'))) > 1) off.push(`${fontScale}: the five do not fill the row: ${wide.join(', ')}`);
      for (const p of touch) if (!p || p.width < 44 || p.height < 44) off.push(`${fontScale}: ${String(p?.part.props.accessibilityLabel)} is ${p?.width} by ${p?.height}`);
      for (const p of [...touch, ...words]) if (!p || p.x < 24 || p.x + p.width > width - 24 + 0.5) off.push(`${fontScale}: ${String(p?.part.props.accessibilityLabel ?? p?.part.children?.[0])} from ${p?.x} for ${p?.width}`);
      await view.unmount();
      client.clear();
    }
    expect(off).toEqual([]);
  });

  it('15: "Kim\'s questions did not load." and its Try again stand whole at 320 wide with text at 200 percent', async () => {
    await act(async () => Dimensions.set({ window: { width: 320, height: 568, scale: 2, fontScale: 2 } }));
    mockAsk.mockRejectedValue(new Error('No connection'));
    const view = await open('m1');
    const laid = onPhone([view.toJSON() as unknown as Part], { width: 320, height: 568 - 128, fontScale: 2 });
    const [line, again] = [laid.find((p) => p.part.children?.[0] === FAILED), laid.find((p) => p.part.props.accessibilityLabel === 'Try again')];
    if (!line || !again) throw new Error('not drawn');
    expect(line.x >= 24 && line.x + line.width <= 296 && again.x >= 20 && again.x + again.width <= 300 && again.height >= 44).toBe(true);
    expect(again.x >= line.x + line.width || again.y >= line.y + line.height).toBe(true);
  });
});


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
