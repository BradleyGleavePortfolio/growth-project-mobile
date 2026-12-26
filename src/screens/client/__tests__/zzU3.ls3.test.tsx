/**
 * CHECKIN-KEPT-M, the client's side: the coach's own questions on the check-in page, and the answers to them. The real page
 * over the app's own hooks, beside a pretend server that asks and keeps by the server's rule (check-in-questions.ts and
 * check-ins.service.ts of the server): what a message asks stands on its card, an answer that is not sent stays as it is
 * kept, null takes it back, and answers sent for another day move there. The numbers are the points of the order.
 */
import React from 'react';
import { AccessibilityInfo, Alert, AppState, Dimensions } from 'react-native';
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

import HabitsScreen from '../HabitsScreenU3';

type Value = string | number | boolean | null;
type Question = { id: string; kind: string; text: string };
type Card = { id: string; piece: string; sent_at: string; ask: string[]; own: Question[] };
type Kept = { id: string; piece: string; at: string; own: Array<Question & { value: Value }> };
type Row = { id: string; date: string; mood: number | null; energy: number | null; sleep_hours: number | null; notes: string | null; answers: { asks: Kept[] } | null };
type Sent = { date: string; mood?: number; energy?: number; sleep_hours?: number; notes?: string | null; ask?: { id: string; own: Array<{ id: string; value: Value }> } };
const [WED, THU] = ['2026-10-14', '2026-10-15'];
const FOUR = ['mood', 'energy', 'sleep', 'note'];
const Q: Record<string, Question> = {
  words: { id: 'q-words', kind: 'words', text: 'What was hard this week?' },
  scale: { id: 'q-scale', kind: 'scale', text: 'How hungry were you?' },
  yes: { id: 'q-yes', kind: 'yes_no', text: 'Did you walk every day?' },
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
const page = (ask?: string, opening?: object) => <QueryClientProvider client={client}><HabitsScreen initialTab="checkin" {...(ask ? { ask } : {})} {...(opening ? { opening } : {})} /></QueryClientProvider>;
async function open(ask?: string) {
  const view = await render(page(ask));
  await waitFor(() => expect(view.getByTestId('checkin-save')).toBeTruthy());
  await still();
  return view;
}
type View_ = Awaited<ReturnType<typeof open>>;
/** Every request is answered and drawn. */
const still = async () => { await waitFor(() => expect(client.isFetching()).toBe(0)); await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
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


const FRI = '2026-10-16';
const later = (id: string, own: Question[], day: string): Card => ({ ...card(id, own), sent_at: `${day}T07:00:00.000Z` });
const seen = (view: View_, text: string) => paper(view).includes(text);
const says = (view: View_) => [paper(view).some((l) => l.startsWith('Saved Wed')), button(view)];
/** tgp://checkin/today, or Home once more, over the page that is open. */
const link = async (view: View_) => { await view.rerender(page(undefined, {})); await still(); await waitFor(() => expect(view.getByTestId('checkin-save')).toBeTruthy()); };

describe('LS 1268 round 3', () => {
  it('N1 two nights: a changed answer of Wednesday, saved on Thursday, goes to Wednesday and stands; on Friday the page is Friday\u2019s', async () => {
    cards = [card('wed', [Q.scale])];
    const view = await open();
    await tap(view, '4 of 5');
    await saved(view);
    await tap(view, '5 of 5');
    cards = [later('thu', [Q.yes], THU), ...cards];
    await on(THU);
    expect(says(view)).toEqual([true, 'Update check-in']);
    await saved(view, 2);
    expect(posted[1]).toEqual({ date: WED, ask: { id: 'wed', own: [{ id: 'q-scale', value: 5 }] } });
    expect([chosen(view, '5 of 5'), seen(view, Q.yes.text), button(view)]).toEqual([true, false, 'Update check-in']);
    await on(FRI);
    expect([seen(view, Q.scale.text), seen(view, Q.yes.text), button(view)]).toEqual([false, true, 'Save check-in']);
    await tap(view, 'No');
    await still();
    await tap(view, 'Great');
    await saved(view, 3);
    expect([posted[2], rows[WED].mood, rows[THU]]).toEqual([{ date: FRI, mood: 5, ask: { id: 'thu', own: [{ id: 'q-yes', value: false }] } }, null, undefined]);
  });

  it('N2 the link after midnight: over a saved Wednesday, and over an answer put back, it opens Thursday\u2019s, and the answer lands there', async () => {
    for (const taps of [[], ['5 of 5', '4 of 5']]) {
      mockDay = WED;
      [cards, rows, posted] = [[card('wed', [Q.scale])], {}, []];
      const view = await open();
      await tap(view, '4 of 5');
      await saved(view);
      for (const one of taps) await tap(view, one);
      cards = [later('thu', [Q.scale], THU), ...cards];
      await on(THU);
      await link(view);
      expect([chosen(view, '4 of 5'), ...says(view)]).toEqual([false, false, 'Save check-in']);
      await tap(view, '2 of 5');
      await saved(view, 2);
      expect([posted[1], kept().find((k) => k.id === 'wed')?.own[0].value]).toEqual([{ date: THU, ask: { id: 'thu', own: [{ id: 'q-scale', value: 2 }] } }, 4]);
      await view.unmount();
      client.clear();
    }
  });

  it('N3 from the chat, saved, over midnight: the page says Wednesday, a change and the mood go there, and Thursday\u2019s stays open', async () => {
    cards = [card('wed', [Q.scale])];
    const view = await open('wed');
    await tap(view, '4 of 5');
    await saved(view);
    cards = [later('thu', [Q.yes], THU), ...cards];
    await on(THU);
    expect([...says(view), seen(view, Q.yes.text)]).toEqual([true, 'Update check-in', false]);
    await tap(view, '3 of 5');
    await saved(view, 2);
    expect([posted[1], rows[THU]]).toEqual([{ date: WED, ask: { id: 'wed', own: [{ id: 'q-scale', value: 3 }] } }, undefined]);
    expect(asks().data.ask?.id).toBe('thu');
  });

  it('N4 the read after the save failed, the same day: nothing is lost, a second and a third save go along as before', async () => {
    cards = [card('wed', [Q.scale])];
    const view = await open();
    await tap(view, '4 of 5');
    mockAsk.mockRejectedValue(new Error('No connection'));
    await saved(view);
    expect([chosen(view, '4 of 5'), button(view)]).toEqual([true, 'Update check-in']);
    await tap(view, '5 of 5');
    await still();
    await saved(view, 2);
    await tap(view, 'Great');
    await saved(view, 3);
    expect(posted.slice(1)).toEqual([{ date: WED, ask: { id: 'wed', own: [{ id: 'q-scale', value: 5 }] } }, { date: WED, mood: 5, ask: { id: 'wed', own: [] } }]);
    expect([chosen(view, '5 of 5'), chosen(view, 'Great'), button(view)]).toEqual([true, true, 'Update check-in']);
  });

  it('N5 the read after the save failed; on Thursday it works again and an older one is open: that one is asked, and what was chosen before stays', async () => {
    cards = [card('wed', [Q.scale]), { ...card('tue', [Q.words]), sent_at: '2026-10-13T07:00:00.000Z' }];
    const view = await open();
    await tap(view, '4 of 5');
    mockAsk.mockRejectedValue(new Error('No connection'));
    await saved(view);
    await on(THU);
    expect(seen(view, Q.scale.text)).toBe(false);
    await tap(view, 'Great');
    mockAsk.mockImplementation(async (message?: string) => asks(message));
    await act(async () => { await client.refetchQueries({ queryKey: ['check-ins', 'ask'] }); });
    await still();
    expect([seen(view, Q.words.text), chosen(view, 'Great')]).toEqual([true, true]);
    await write(view, Q.words.text, 'Tuesday');
    await saved(view, 2);
    expect([posted[1], rows[WED].mood]).toEqual([{ date: THU, mood: 5, ask: { id: 'tue', own: [{ id: 'q-words', value: 'Tuesday' }] } }, null]);
  });

  it('N6 one answer put back, one changed: Wednesday stays, and only the changed one goes, to Wednesday; a space more is no change', async () => {
    cards = [card('wed', [Q.words, Q.scale])];
    rows[WED] = row(WED, { answers: answered(cards[0], { 'q-words': 'Late dinners', 'q-scale': 4 }) });
    const view = await open();
    await write(view, Q.words.text, 'Late dinners ');
    await tap(view, '5 of 5');
    await still();
    await on(THU);
    expect(says(view)).toEqual([true, 'Update check-in']);
    await saved(view);
    expect(posted[0]).toEqual({ date: WED, ask: { id: 'wed', own: [{ id: 'q-scale', value: 5 }] } });
    await write(view, Q.words.text, 'Late dinners  ');
    await on(FRI);
    expect([seen(view, Q.scale.text), button(view)]).toEqual([false, 'Save check-in']);
  });

  it('N7 half typed, never saved, a newer one came over night: it lands on Thursday under its own question, and the next way in asks the newer one', async () => {
    cards = [card('wed', [Q.words])];
    const view = await open();
    await write(view, Q.words.text, 'Half');
    cards = [later('thu', [Q.yes], THU), ...cards];
    await on(THU);
    await write(view, Q.words.text, 'Half and whole');
    await saved(view);
    expect([posted, rows[WED]]).toEqual([[{ date: THU, ask: { id: 'wed', own: [{ id: 'q-words', value: 'Half and whole' }] } }], undefined]);
    await link(view);
    expect(seen(view, Q.yes.text)).toBe(true);
  });

  it('N8 an answer to Thursday\u2019s, not saved, on the page left from Wednesday: Friday takes it, neither Wednesday nor Thursday', async () => {
    cards = [card('wed', [Q.scale])];
    const view = await open();
    await tap(view, '4 of 5');
    await saved(view);
    cards = [later('thu', [Q.yes], THU), ...cards];
    await on(THU);
    await tap(view, 'No');
    await still();
    await on(FRI);
    expect([chosen(view, 'No'), ...says(view)]).toEqual([true, false, 'Save check-in']);
    await saved(view, 2);
    expect(posted[1]).toEqual({ date: FRI, ask: { id: 'thu', own: [{ id: 'q-yes', value: false }] } });
  });

  it('N9 Try again after the first read failed: the form and the mood stay while it is on its way, then the question is there', async () => {
    cards = [card('wed', [Q.yes])];
    let read!: () => void;
    mockAsk.mockRejectedValueOnce(new Error('No connection')).mockImplementationOnce(() => new Promise((done) => { read = () => done(asks()); }));
    const view = await open();
    await tap(view, 'Great');
    await fireEvent.press(view.getByLabelText('Try again'));
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect([!!view.queryByTestId('checkin-loading'), chosen(view, 'Great')]).toEqual([false, true]);
    await act(async () => read());
    await still();
    await tap(view, 'Yes');
    await saved(view);
    expect(posted).toEqual([{ date: WED, mood: 5, ask: { id: 'wed', own: [{ id: 'q-yes', value: true }] } }]);
  });

  it('N10 race: 5 is on its way over midnight and the client has gone back to 4 meanwhile: the 4 is still there as not saved', async () => {
    cards = [card('wed', [Q.scale])];
    rows[WED] = row(WED, { answers: answered(cards[0], { 'q-scale': 4 }) });
    const view = await open();
    await tap(view, '5 of 5');
    await still();
    let reply!: () => void;
    mockSave.mockImplementationOnce((body: Sent) => new Promise((done) => { posted.push(JSON.parse(JSON.stringify(body)) as Sent); reply = () => done(keep(posted[0])); }));
    await save(view);
    await waitFor(() => expect(posted).toHaveLength(1));
    await tap(view, '4 of 5');
    mockDay = THU;
    await act(async () => { [...front].forEach((say) => say('active')); });
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    await act(async () => reply());
    await still();
    expect({ kept: kept()[0].own[0].value, stands: seen(view, Q.scale.text) && chosen(view, '4 of 5') }).toEqual({ kept: 5, stands: true });
  });
});
