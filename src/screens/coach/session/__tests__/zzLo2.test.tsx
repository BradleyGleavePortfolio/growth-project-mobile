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

type Page = Awaited<ReturnType<typeof mount>>;
const st = (p: Page) => p.view.getByTestId('book-press').props.accessibilityState as { busy: boolean; disabled: boolean };
const TOLD = /will be told\./;
const held = () => { // a press that waits until it is told how it ended
  let end: (how: () => Promise<unknown>) => Promise<void> = async () => undefined;
  book = (b) => new Promise((done, fail) => { end = async (how) => { await act(async () => { how().then(done, fail); }); await wait(500); }; void b; });
  return (how: (b: Body) => Promise<unknown>) => end(() => how(presses()[presses().length - 1]));
};
const timeout = () => Object.assign(new Error('timeout of 30000ms exceeded'), { isAxiosError: true, code: 'ECONNABORTED' });

describe('LO2 3: the lock', () => {
  it.each([['client', 'book-client-ana'], ['kind', 'book-kind-form']])('the choice of %s first and Book in the same moment: what is sent is what the page shows', async (row, id) => {
    book = never;
    const p = await mount({ clientId: 'jordan' });
    await p.press(`book-${row}`);
    const [button, other] = [p.view.getByTestId('book-press'), p.view.getByTestId(id)];
    await act(async () => { await fireEvent.press(other); await fireEvent.press(button); });
    await wait(500);
    const [sent] = presses();
    const shown = [p.rows()[0].includes('Ana') ? 'ana' : 'jordan', p.rows()[1].includes('Form') ? 'form' : 'strength'];
    expect(sent ? [sent.client_id, sent.session_type_id] : shown).toEqual(shown);
  });

  it('two fingers, Book and the row Time, then a time: nothing changes while it is on its way, and after a lost answer the same press is one tap away', async () => {
    const end = held();
    const p = await mount({ clientId: 'jordan' });
    const [button, time] = [p.view.getByTestId('book-press'), p.view.getByTestId('book-time')];
    await act(async () => { await fireEvent.press(button); await fireEvent.press(time); });
    await wait(500);
    if (p.there(`time-${iso('18 10:00')}`)) await p.press(`time-${iso('18 10:00')}`);
    expect([p.rows()[2], presses().map((b) => b.starts)]).toEqual([MON, [[iso('18 9:00')]]]);
    await end(async () => { throw offline(); });
    expect(p.said()).toMatch(/^The connection dropped/);
    if (p.opened().includes('time')) await p.press('book-time');
    book = booked;
    expect(p.button()).toBe(BOOK);
    await p.press('book-press');
    expect(presses()[1]).toEqual(presses()[0]);
  });

  it.each<[string, () => unknown]>([['no answer for 30 seconds', timeout], ['offline', offline], ['500', () => refused(500)], ['401', () => refused(401)], ['COACH_NOT_BOOKABLE', () => refused(403, 'COACH_NOT_BOOKABLE')], ['SLOT_TAKEN', () => refused(409, 'SLOT_TAKEN')], ['an answer that is no booking', () => new Error('The booking answer held no session.')]])(
    'after %s every row and every choice takes a tap again, and Back never waited', async (_name, err) => {
      open.form.push('18 10:00');
      const end = held();
      const p = await mount({ clientId: 'jordan' });
      await p.press('book-press', 0);
      await wait(29_000);
      expect([st(p), p.has('Jordan will be told.'), ['client', 'kind', 'time'].map((r) => p.view.getByTestId(`book-${r}`).props.accessibilityState.disabled)]).toEqual([{ busy: true, disabled: true }, true, [true, true, true]]);
      await fireEvent.press(p.view.getByLabelText('Back'));
      expect(p.navigation.goBack).toHaveBeenCalledTimes(1);
      await end(async () => { throw err(); });
      expect([p.said() === null, st(p).busy]).toEqual([false, false]);
      if (!p.opened().includes('client')) await p.press('book-client');
      await p.press('book-client-ana');
      expect(p.rows()[0]).toBe('Client, Ana Reyes');
      await p.press('book-kind');
      await p.press('book-kind-form');
      expect(p.rows()[1]).toBe('Session, Form review, 45 min');
      if (!p.opened().includes('time')) await p.press('book-time');
      await p.time(18, '10:00');
      book = booked;
      await p.press('book-press');
      expect([presses().length, presses()[1].client_id, presses()[1].session_type_id, presses()[1].id === presses()[0].id, p.has('Ana was told.')]).toEqual([2, 'ana', 'form', false, true]);
    });

  it('a first look that never comes: the button turns, the rows stay open to a tap, and after the limit the page says so', async () => {
    let fail: (e: unknown) => void = () => undefined;
    look = () => new Promise((_d, f) => { fail = f; });
    const p = await mount({ clientId: 'jordan' });
    await wait(29_000);
    expect([st(p).busy, p.has(TOLD), p.has('Loading')]).toEqual([true, false, false]);
    await p.press('book-client');
    expect(p.opened()).toEqual(['client']);
    await p.press('book-client');
    await act(async () => fail(timeout()));
    await wait();
    expect([st(p).busy, p.button(), p.has('The time could not be checked.')]).toEqual([false, `(${BOOK})`, true]);
    look = dates;
    await fireEvent.press(p.view.getByText('Try again'));
    await wait(400);
    expect([p.button(), p.has('Jordan will be told.')]).toEqual([BOOK, true]);
  });
});

describe('LO2 2: each sentence is true in whatever order a coach taps', () => {
  const dice = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  it.each(Array.from({ length: 16 }, (_, i) => i + 1))('walk %i', async (seed) => {
    const next = dice(seed * 7919);
    const one = <T,>(all: readonly T[]) => all[Math.floor(next() * all.length)];
    const server: Record<string, string> = {};
    open.strength = ['14 9:00', '14 10:00', '18 9:00', '18 10:00', '18 11:00'];
    const word = (at: string) => (server[at] ??= one(['open', 'open', 'time_off', 'outside_hours', 'taken']));
    const wrong: string[] = [];
    look = async (q) => {
      await new Promise((r) => setTimeout(r, one([0, 200, 900])));
      if (next() < 0.12) throw one([offline(), refused(403, 'COACH_NOT_BOOKABLE'), refused(404)]);
      const state = word(q.start_at) as BookingDate['state'];
      return { ...(await dates(q)), dates: [{ start_at: q.start_at, end_at: later(q.start_at.length ? '18 9:00' : '18 9:00'), state, skipped: state === 'taken', taken_by: state === 'taken' ? { client_name: 'Leo Park', start_at: q.start_at, end_at: q.start_at } : null }] };
    };
    book = async (b) => { await new Promise((r) => setTimeout(r, one([0, 700]))); throw one([offline(), refused(409, 'SLOT_TAKEN'), refused(500)]); void b; };
    const p = await mount(next() < 0.5 ? { clientId: 'jordan' } : undefined, undefined, 0);
    const check = (after: string) => {
      const s = st(p); const rows = p.rows(); const words = p.view.getByTestId('book-press').props.accessibilityLabel as string;
      const sending = post.mock.calls.length > 0 && rows.length > 0 && p.view.getByTestId('book-client').props.accessibilityState.disabled === true;
      const told = p.has(TOLD);
      if (told !== (!s.disabled || sending)) wrong.push(`${after}: told ${told}, button ${JSON.stringify(s)}, sending ${sending}`);
      const name = /^Client, (\w+) /.exec(rows[0])?.[1];
      if (told && !p.has(`${name} will be told.`)) wrong.push(`${after}: told another than ${name}`);
      if (!s.disabled) {
        const at = /Time, (.*? [AP]M)/.exec(rows[2])?.[1];
        if (words !== `Book ${at}`) wrong.push(`${after}: "${words}" over "${rows[2]}"`);
      }
      const line = p.line();
      if (line && !p.pale() && !s.disabled && line === 'This is your time off.' && !Object.values(server).includes('time_off')) wrong.push(`${after}: ${line}`);
      if (sending) { const last = presses()[presses().length - 1]; if (!rows[0].toLowerCase().includes(last.client_id) || !rows[1].toLowerCase().includes(last.session_type_id)) wrong.push(`${after}: sent ${JSON.stringify(last)} under ${rows.join(' / ')}`); }
      if (p.has('Loading') && s.busy) wrong.push(`${after}: loading and turning`);
    };
    check('open');
    for (let i = 0; i < 22; i++) {
      const ids = ['book-client', 'book-kind', 'book-time', 'book-press', 'book-press', 'book-client-ana', 'book-client-jordan', 'book-kind-form', 'book-kind-strength', 'time-day-2027-01-14', 'time-day-2027-01-18', ...open.strength.map((at) => `time-${iso(at)}`)].filter((t) => p.there(t));
      const id = one(ids);
      const before = [p.rows(), presses().length, st(p).disabled] as const;
      await p.press(id, one([0, 100, 500, 1500]));
      if (id === 'book-press' && presses().length > before[1]) {
        const last = presses()[presses().length - 1];
        if (before[2]) wrong.push('a grey button sent');
        if (!before[0][0].toLowerCase().includes(last.client_id) || !before[0][1].toLowerCase().includes(last.session_type_id) || !before[0][2].includes(p.view ? new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' }).format(new Date(last.starts[0])).replace(/\u202F/g, ' ') : '')) wrong.push(`sent ${JSON.stringify(last)} from ${before[0].join(' / ')}`);
        if (server[last.starts[0]] === 'taken') wrong.push('a taken time was sent');
      }
      check(`${i} ${id}`);
    }
    await wait(4000);
    check('end');
    expect([st(p).busy, wrong]).toEqual([false, []]);
  });
});
