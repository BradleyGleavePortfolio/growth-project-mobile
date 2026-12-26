/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 *
 * COACH-BOOK-M: a coach books a session with a client, on the real page. Only the server and the phone's own picker are
 * stand-ins. The number at the head of each case is the point of the order it holds; the last cases are laid out by the
 * phone's own engine (testSupport/phoneScreen.ts).
 */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, Dimensions, Keyboard, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { BookingDate, BookingDates, BookedSessions, SessionType } from '../../../../api/schedulingApi';
import type { AssignableClient } from '../../../../api/programsApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useFocusEffect: (run: () => void) => require('react').useEffect(run, [run]) })); // the page stands in no navigator here
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: { display: string; style?: object }) =>
  require('react').createElement(require('react-native').View, { ...props, style: [props.style, { width: 310, height: props.display === 'inline' ? 380 : 216 }] }) }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() }, coachApi: {} }));
jest.mock('../../../../api/programsApi', () => ({ ...jest.requireActual('../../../../api/programsApi'), programsApi: { assignableClients: jest.fn() } }));

import api from '../../../../services/api';
import { programsApi } from '../../../../api/programsApi';
import { jan, NOW } from '../../../../testSupport/coachDay';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import * as picker from '../../../../ui/pickers/PhonePicker';
import CoachBookScreen from '../CoachBookScreen';

jest.setTimeout(300_000);
const [get, post] = [api.get as jest.Mock, api.post as jest.Mock];
const roster = programsApi.assignableClients as jest.Mock;
const iso = (at: string) => jan(at).toISOString();
const later = (at: string, minutes = 60) => new Date(+jan(at) + minutes * 60_000).toISOString();
const type = (id: string, name: string, over: Partial<SessionType> = {}) => ({ id, name, duration_minutes: 60, archived_at: null, is_welcome: false, ...over }) as SessionType;
const person = (id: string, name: string): AssignableClient => ({ id, name, email: '' });
const refused = (status: number, code?: string, more = {}) => Object.assign(new Error(String(status)), { isAxiosError: true, response: { status, data: { code, ...more } } });
const offline = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
const never = () => new Promise<never>(() => undefined);

/** What the server holds. A date it does not name is open. */
let clients: AssignableClient[];
let kinds: SessionType[];
let open: Record<string, string[]>;
let states: Record<string, Partial<BookingDate>>;
let zone: string | null;
let link: string;
type Params = { client_id: string; session_type_id: string; start_at: string; count: number };
type Body = { id: string; client_id: string; session_type_id: string; starts: string[] };
const looks = () => get.mock.calls.filter(([path]) => path === '/scheduling/coach/bookings/dates').map(([, o]) => o.params as Params);
const slots = () => get.mock.calls.filter(([path]) => String(path).includes('open-slots')).map(([, o]) => o.params as Record<string, string>);
const presses = () => post.mock.calls.map(([, body]) => body as Body);
const dates = async (p: Params): Promise<BookingDates> => ({ timezone: 'America/Los_Angeles', client_time_zone: zone,
  dates: [{ start_at: p.start_at, end_at: p.start_at, state: 'open', skipped: false, taken_by: null, ...states[p.start_at] }] });
const booked = async (b: Body): Promise<BookedSessions> => ({ count: b.starts.length, last_start_at: b.starts[b.starts.length - 1],
  session: { id: b.id, start_at: b.starts[0], meeting_link_status: link } as BookedSessions['session'] });
let look: (p: Params) => Promise<unknown>;
let book: (b: Body) => Promise<unknown>;
let queries: QueryClient[] = [];
let aloud: jest.SpyInstance;

beforeEach(() => {
  jest.useFakeTimers({ now: NOW }); // Wednesday, January 13, 9:41 AM
  clients = [person('ana', 'Ana Reyes'), person('jordan', 'Jordan Fox'), person('leo', 'Leo Park')];
  kinds = [type('old', 'Old talk', { archived_at: '2026-01-01' }), type('hello', 'Welcome call', { is_welcome: true, duration_minutes: 20 }), type('strength', 'Strength session'), type('form', 'Form review', { duration_minutes: 45 })];
  open = { strength: ['13 16:00', '18 9:00', '18 10:00', '19 9:00'], form: ['14 8:00', '18 9:00'], hello: ['15 9:00'] };
  [states, zone, link, look, book] = [{}, 'America/New_York', 'pending', dates, booked];
  roster.mockImplementation(async () => clients);
  get.mockImplementation(async (path: string, o: { params: Record<string, string> }) => {
    if (path === '/scheduling/coach/bookings/dates') return { data: await look(o.params as unknown as Params) };
    if (path.includes('open-slots')) {
      return { data: { timezone: 'America/Los_Angeles', slots: (open[o.params.session_type_id] ?? []).map((at) => ({ start_at: iso(at), end_at: later(at) })).filter((s) => s.start_at >= o.params.from && s.start_at < o.params.to) } };
    }
    return { data: kinds };
  });
  post.mockImplementation(async (_path: string, body: Body) => ({ data: await book(body) }));
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});
afterEach(async () => { await cleanup(); queries.forEach((c) => c.clear()); queries = []; jest.restoreAllMocks(); jest.clearAllMocks(); jest.useRealTimers(); });

/** Time goes by in steps, for what is drawn after an answer asks for the next one. */
async function wait(ms = 0) {
  const step = Math.max(50, ms / 10);
  for (const by of [0, 0, 0, ...Array.from({ length: Math.ceil(ms / step) }, (_, i) => Math.min(step, ms - i * step)), 0]) await act(async () => { await jest.advanceTimersByTimeAsync(by); });
}
const plain = (words: string) => words.replace(/\u00A0/g, ' ');
const css = (p?: Part) => (StyleSheet.flatten(p?.props.style as object) ?? {}) as { position?: string; flexShrink?: number; opacity?: number };
const drawn = (p: Part | string): string => (typeof p === 'string' ? plain(p) : (p.children ?? []).map(drawn).join(''));

async function mount(params?: { clientId?: string; startAt?: string }, [width, height, fontScale] = [390, 746, 1], settle = 400) {
  const size = { width, height, scale: 2, fontScale };
  Dimensions.set({ window: size, screen: size });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  queries.push(client);
  const heard: Record<string, () => void> = {};
  const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: (event: string, run: () => void) => { heard[event] = run; return () => undefined; } };
  const view = await render(<QueryClientProvider client={client}><CoachBookScreen route={{ params }} navigation={navigation} /></QueryClientProvider>);
  await wait();
  if (settle) await wait(settle);
  const label = (id: string) => plain(view.getByTestId(id).props.accessibilityLabel);
  const texts = (id: string) => { const part = view.queryByTestId(id); return part ? within(part).queryAllByText(/./).map((n) => plain([n.props.children].flat(9).join(''))).filter((words) => !/^[\uE000-\uF8FF\u{F0000}-\u{FFFFD}]$/u.test(words)) : []; }; // without the drawn signs
  const press = async (id: string, ms = 500) => { await fireEvent.press(view.getByTestId(id)); await wait(ms); };
  return {
    view, client, navigation, press, texts, label,
    rows: () => ['client', 'kind', 'time'].map((r) => label(`book-${r}`)),
    /** The rows that stand open. */
    opened: () => ['client', 'kind', 'time'].filter((r) => view.getByTestId(`book-${r}`).props.accessibilityState?.expanded),
    /** The words of the button, in brackets while it takes no press. */
    button: () => { const { accessibilityLabel: words, accessibilityState: state } = view.getByTestId('book-press').props; return state.disabled ? `(${words})` : words as string; },
    line: () => texts('book-line')[0] ?? null,
    pale: () => css(view.getByTestId('book-line') as unknown as Part).opacity === 0.5,
    said: () => (view.queryByTestId('book-said')?.props.children as string | undefined) ?? null,
    has: (words: string | RegExp) => view.queryAllByText(words).length > 0,
    there: (id: string) => !!view.queryByTestId(id),
    time: async (day: number, at: string) => { if (view.queryByTestId(`time-day-2027-01-${day}`)) await press(`time-day-2027-01-${day}`, 0); await press(`time-${iso(`${day} ${at}`)}`); },
    /** A moment by the phone's own calendar and wheels; without `done` the wheels stay open. */
    wheels: async (at: string, done = true) => {
      await press('time-other');
      for (let i = 0; i < 2; i++) { await act(async () => view.getByTestId('time-wheels').props.onValueChange({}, jan(at))); if (i === 0 || done) await press('time-wheels-done'); }
    },
    focus: async (event: 'focus' | 'blur') => { await act(async () => heard[event]()); await wait(); },
    lay: () => onPhone([view.toJSON() as unknown as Part], size),
    /** Whether a cover lies over it, which takes a tap and does nothing. */
    covered: (testID: string) => {
      const all = onPhone([view.toJSON() as unknown as Part], size);
      const it_ = all.find((q) => q.part.props.testID === testID)!;
      return all.some((c) => !!c.part.props.onStartShouldSetResponder && css(c.part).position === 'absolute' && c.y <= it_.y && c.y + c.height >= it_.y + it_.height - 0.01);
    },
  };
}
const MON = 'Time, Mon, Jan 18, 9:00 AM, 12:00 PM for Jordan';
const BOOK = 'Book Mon, Jan 18, 9:00 AM';


const DROPPED = /The connection dropped/;
const pressState = (p: Awaited<ReturnType<typeof mount>>) => p.view.getByTestId('book-press').props.accessibilityState as { busy: boolean; disabled: boolean };
const table: unknown[] = [];
afterAll(() => { process.stdout.write(`LS2TABLE ${JSON.stringify(table)}\n`); });

describe('LS2: the moment of the press', () => {
  it.each([['client', 'ana', 'client_id'], ['kind', 'form', 'session_type_id']] as const)('R1 %s tapped, then Book, before the page is drawn again: what is sent is what the page shows', async (row, id, field) => {
    let go: () => void = () => undefined;
    book = () => new Promise((_d, fail) => { go = () => fail(offline()); });
    const p = await mount({ clientId: 'jordan' });
    await p.press(`book-${row}`);
    const [button, other] = [p.view.getByTestId('book-press'), p.view.getByTestId(`book-${row}-${id}`)];
    await act(async () => { await fireEvent.press(other); await fireEvent.press(button); });
    await wait(500);
    const [sent, shown] = [presses().map((b) => b[field]), p.rows()];
    table.push(['R1', row, sent, shown, p.has('Jordan will be told.'), p.has('Ana will be told.')]);
    await act(async () => go()); await wait(500);
    table.push(['R1 after a lost answer', row, p.said(), p.rows(), p.button()]);
    if (sent.length) expect(shown.join(' ')).toContain(row === 'client' ? { jordan: 'Jordan', ana: 'Ana' }[sent[0]]! : { strength: 'Strength', form: 'Form' }[sent[0]]!);
  });

  it('R2 the same two taps, each heard by itself as on a phone: nothing is sent for the old choice', async () => {
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-client');
    await fireEvent.press(p.view.getByTestId('book-client-ana'));
    await fireEvent.press(p.view.getByTestId('book-press'));
    expect(presses()).toEqual([]);
    await wait(500);
    await p.press('book-press');
    expect(presses().map((b) => b.client_id)).toEqual(['ana']);
  });

  it('R3 the row Time opened in the moment of the press, and another time tapped meanwhile: the same press again after a lost answer', async () => {
    let go: () => void = () => undefined;
    book = () => new Promise((_d, fail) => { go = () => fail(offline()); });
    const p = await mount({ clientId: 'jordan' });
    const [button, time] = [p.view.getByTestId('book-press'), p.view.getByTestId('book-time')];
    await act(async () => { await fireEvent.press(button); await fireEvent.press(time); });
    await wait(500);
    const other = p.view.queryByTestId(`time-${iso('18 10:00')}`);
    table.push(['R3 while', p.opened(), !!other, pressState(p), p.label('book-press')]);
    if (other) { await fireEvent.press(other); await wait(500); }
    expect(p.rows()[2]).toBe(MON);
    await act(async () => go()); await wait(500);
    table.push(['R3 after', p.said(), p.opened(), p.button(), p.rows()]);
    if (p.opened().length) await p.press('book-time');
    book = booked;
    await p.press('book-press');
    expect([presses().length, presses()[1], p.there('coach-booked')]).toEqual([2, presses()[0], true]);
  });

  it('R4 no answer for 30 seconds, then the time limit of the app: nothing moves meanwhile, and after it every choice takes a tap again', async () => {
    book = () => new Promise((_d, fail) => { setTimeout(() => fail(Object.assign(new Error('timeout of 30000ms exceeded'), { isAxiosError: true, code: 'ECONNABORTED' })), 30_000); });
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-client');
    await p.press('book-press', 0);
    for (const id of ['book-client-ana', 'book-kind', 'book-time', 'book-client', 'book-press']) await p.press(id, 100);
    expect([p.rows()[0], p.opened(), presses().length, pressState(p).busy]).toEqual(['Client, Jordan Fox', ['client'], 1, true]);
    await wait(31_000);
    expect([p.said(), pressState(p)]).toEqual([expect.stringMatching(DROPPED), { busy: false, disabled: false }]);
    book = booked;
    await p.press('book-client-ana');
    expect([p.said(), p.rows()[0], p.button()]).toEqual([null, 'Client, Ana Reyes', BOOK]);
    await p.press('book-press');
    expect([presses().map((b) => b.client_id), presses()[0].id === presses()[1].id, p.there('coach-booked')]).toEqual([['jordan', 'ana'], false, true]);
  });

  it('R5 an answer that never comes: Back is open all the time', async () => {
    book = never;
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press', 0);
    await fireEvent.press(p.view.getByLabelText(/back/i));
    expect(p.navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it.each([['just taken', () => refused(409, 'SLOT_TAKEN')], ['no answer', offline], ['a refusal', () => refused(403, 'COACH_NOT_BOOKABLE')]])('R6 after %s another client can be taken and booked', async (_name, err) => {
    book = async () => { throw err(); };
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press');
    book = booked;
    if (!p.opened().includes('client')) await p.press('book-client');
    await p.press('book-client-ana');
    if (p.opened().includes('time')) await p.time(18, '10:00');
    await p.press('book-press');
    expect([presses().map((b) => b.client_id), p.there('coach-booked')]).toEqual([['jordan', 'ana'], true]);
  });
});

describe('LS2: the first look', () => {
  it('F1 refused for Jordan, then Ana: the button turns for Ana and takes the press after it', async () => {
    look = async (q) => { if (q.client_id === 'jordan') throw refused(403, 'COACH_NOT_BOOKABLE'); return dates(q); };
    const p = await mount({ clientId: 'jordan' });
    expect([p.line(), p.button(), pressState(p).busy]).toEqual(['This client cannot book sessions with you.', `(${BOOK})`, false]);
    await p.press('book-client');
    await p.press('book-client-ana', 0);
    const during = pressState(p).busy;
    await wait(500);
    table.push(['F1 turns for the next client', during]);
    expect([p.line(), p.button(), pressState(p).busy, p.has('Ana will be told.')]).toEqual([null, BOOK, false, true]);
  });

  it('F2 not checked, Try again that fails, Try again that answers: the button never turns for good', async () => {
    look = async () => { throw offline(); };
    const p = await mount({ clientId: 'jordan' });
    const again = async () => { await fireEvent.press(within(p.view.getByTestId('book-look-error')).getByRole('button')); await wait(500); };
    expect([p.there('book-look-error'), pressState(p).busy, p.has('Jordan will be told.')]).toEqual([true, false, false]);
    await again();
    expect([p.there('book-look-error'), pressState(p).busy]).toEqual([true, false]);
    look = dates;
    await again();
    expect([p.there('book-look-error'), p.button(), p.has('Jordan will be told.')]).toEqual([false, BOOK, true]);
  });

  it.each([[375, 583, 1], [375, 583, 1.3], [320, 490, 1], [320, 490, 1.3], [390, 699, 1], [390, 699, 2]])('F3 %i by %i, text at %d: the foot while it turns and after it', async (width, height, scale) => {
    let go: () => void = () => undefined;
    look = (q) => new Promise((done) => { go = () => { void dates(q).then(done); }; });
    const p = await mount({ clientId: 'jordan' }, [width, height, scale]);
    const place = () => { const all = p.lay(); return ['coach-book-footer', 'book-press'].map((id) => { const q = all.find((x) => x.part.props.testID === id)!; return [q.y, q.height, q.y + q.height].map(Math.round); }); };
    const turning = place();
    expect(pressState(p).busy).toBe(true);
    await act(async () => go()); await wait(300);
    const after = place();
    table.push(['F3', width, scale, 'foot and button [top, height, end] while it turns', turning, 'after', after]);
    expect([after[1][2] <= height, turning[1][2]]).toEqual([true, after[1][2]]); // the button's foot stays where it is
  });
});
