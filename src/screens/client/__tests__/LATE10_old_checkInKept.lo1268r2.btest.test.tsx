import { notifyManager as lateBy } from '@tanstack/react-query';
const lateClock = setTimeout;
lateBy.setScheduler((told) => { lateClock(told, 10); });
/* eslint-disable */
// @ts-nocheck
/**
 * B-TEST of the review of growth-project-mobile#1268, round 2 (LO lens, B1), over the harness of checkInKept.test.tsx.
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


const wed = (own = [Q.scale]) => card('wed', own);
const tue = (own = [Q.scale]) => yesterdays(card('tue', own));
const thu = (own = [Q.scale]) => ({ ...card('thu', own), sent_at: `${THU}T07:00:00.000Z` });

describe('LO 1268 round 2 B1: a page from Home that was saved on Wednesday and stands open on Thursday', () => {
  it("B1a: Thursday's question is on the page; what the client answers to it stays there and lands on Thursday", async () => {
    cards = [wed(), tue([Q.yes])];
    const view = await open();
    await tap(view, '4 of 5');
    await saved(view);
    cards = [thu([Q.words]), ...cards];
    const before = JSON.stringify(rows[WED]);
    await on(THU);
    expect([seen(view, Q.words.text), seen(view, Q.yes.text), button(view)]).toEqual([true, false, 'Save check-in']);
    await write(view, Q.words.text, 'Slept well');
    await saved(view, 2);
    expect(posted[1]).toEqual({ date: THU, ask: { id: 'thu', own: [{ id: 'q-words', value: 'Slept well' }] } });
    expect([JSON.stringify(rows[WED]) === before, field(view, Q.words.text), button(view)]).toEqual([true, 'Slept well', 'Update check-in']);
  });

  it("B1b: the same question each day: the first tap on Thursday does not bring Wednesday's page", async () => {
    cards = [wed()];
    const view = await open();
    await tap(view, '4 of 5');
    await saved(view);
    cards = [thu(), ...cards];
    await on(THU);
    expect([chosen(view, '4 of 5'), button(view)]).toEqual([false, 'Save check-in']);
    await tap(view, '5 of 5');
    expect([seen(view, 'Saved Wed, Oct 14. Change anything and update.'), chosen(view, '5 of 5'), button(view)]).toEqual([false, true, 'Save check-in']);
    await saved(view, 2);
    expect(posted[1]).toEqual({ date: THU, ask: { id: 'thu', own: [{ id: 'q-scale', value: 5 }] } });
  });
});
