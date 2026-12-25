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
export const MON = 'Time, Mon, Jan 18, 9:00 AM, 12:00 PM for Jordan';
const BOOK = 'Book Mon, Jan 18, 9:00 AM';

const DROPPED = /The connection dropped/;
/** A server that keeps what was booked, looks at it before each answer, and knows an id again. */
function keeper() {
  const held = new Map<string, Body>();
  const at = (start: string) => [...held.values()].find((b) => b.starts[0] === start);
  look = async (q) => {
    const by = at(q.start_at);
    const answer = await dates(q);
    return by ? { ...answer, dates: [{ ...answer.dates[0], state: 'taken', skipped: true, taken_by: { client_name: clients.find((c) => c.id === by.client_id)?.name ?? null, start_at: q.start_at, end_at: q.start_at } }] } : answer;
  };
  const take = async (b: Body) => {
    if (held.has(b.id)) return booked(held.get(b.id)!);
    if (at(b.starts[0])) throw refused(409, 'SLOT_TAKEN', { starts: b.starts });
    held.set(b.id, b);
    return booked(b);
  };
  return { held, take };
}

describe('LS A: the list of clients stands open while the press is on its way', () => {
  const start = async (run: (b: Body) => Promise<unknown>) => {
    let go: () => void = () => undefined;
    book = (b) => new Promise((done, fail) => { go = () => { run(b).then(done, fail); }; });
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-client');
    expect([p.opened(), p.button()]).toEqual([['client'], BOOK]);
    await p.press('book-press', 0);
    expect(presses().map((b) => b.client_id)).toEqual(['jordan']);
    const option = p.view.queryByTestId('book-client-ana');
    if (option) await fireEvent.press(option);
    await wait(500);
    return { p, end: async () => { await act(async () => go()); await wait(500); } };
  };
  it('A1: another client tapped meanwhile is not put in the place of the one who is being booked', async () => {
    const { p, end } = await start(booked);
    expect([p.rows()[0], p.has('Jordan will be told.'), p.has('Ana will be told.')]).toEqual(['Client, Jordan Fox', true, false]);
    await end();
  });
  it('A2: after a lost answer the button and "Tap again to see whether it was booked" speak of the same press', async () => {
    const { p, end } = await start(async () => { throw offline(); });
    await end();
    expect(p.said()).toMatch(DROPPED);
    book = booked;
    await p.press('book-press');
    expect(presses()[1]).toEqual(presses()[0]);
  });
  it('A3: just taken: the client the coach sees is the client the coach tapped last', async () => {
    const { p, end } = await start(async (b) => { throw refused(409, 'SLOT_TAKEN', { starts: b.starts }); });
    const seen = p.rows()[0];
    await end();
    expect(p.rows()[0]).toBe(seen);
  });
  it('A4: booked all the same: the page says who was booked', async () => {
    const { p, end } = await start(booked);
    await end();
    expect(p.texts('booked-card')).toEqual(expect.arrayContaining(['Jordan \u00B7 Strength session', 'Jordan was told.']));
  });
});

describe('LS B: the client of the file is not in the list the phone has', () => {
  const stale = async (refetch: () => Promise<unknown>, updatedAt: number) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: 30_000 }, mutations: { retry: false } } });
    queries.push(client);
    client.setQueryData(['coach', 'programs', 'assignable-clients'], [person('ana', 'Ana Reyes'), person('leo', 'Leo Park')], { updatedAt });
    roster.mockImplementation(refetch as never);
    Dimensions.set({ window: { width: 390, height: 746, scale: 2, fontScale: 1 }, screen: { width: 390, height: 746, scale: 2, fontScale: 1 } });
    const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined };
    const view = await render(<QueryClientProvider client={client}><CoachBookScreen route={{ params: { clientId: 'jordan' } }} navigation={navigation} /></QueryClientProvider>);
    await wait(500);
    return view;
  };
  it('B1: an older list on the phone while the new one is on its way: the page waits and offers nobody else', async () => {
    const view = await stale(never, Date.now() - 3_600_000);
    expect([roster.mock.calls.length, view.queryByTestId('book-client-ana') === null, plain(view.getByTestId('book-client').props.accessibilityLabel)]).toEqual([1, true, 'Client, Loading']);
  });
  it('B2: a list read a moment ago, before this client came in: it is read again, or the page says who is missing', async () => {
    const view = await stale(async () => clients, Date.now() - 5_000);
    expect(plain(view.getByTestId('book-client').props.accessibilityLabel)).toBe('Client, Jordan Fox');
  });
  it('B3: an archived client (not in the list at all): the page says something about it', async () => {
    clients = [person('ana', 'Ana Reyes'), person('leo', 'Leo Park')];
    const p = await mount({ clientId: 'jordan' });
    expect([p.opened(), p.button(), p.texts('book-card')]).toEqual([['client'], '(Pick a client)', expect.arrayContaining([expect.stringMatching(/archived|no longer|not in/i)])]);
  });
});

describe('LS C: a coach who opens Time and is content with what is suggested', () => {
  it.each([['the chosen time', `time-${iso('18 9:00')}`], ['the row itself', 'book-time']])('C: one tap on %s and the button is back, without a wait and with no new question', async (_name, id) => {
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-time');
    expect([p.button(), p.rows()[2], p.has('Jordan will be told.')]).toEqual(['(Pick a time)', 'Time, Mon, Jan 18, 9:00 AM', true]);
    await p.press(id, 0);
    expect([p.button(), p.opened(), looks().length]).toEqual([BOOK, [], 1]);
    await p.press('book-press');
    expect(presses().map((b) => b.starts)).toEqual([[iso('18 9:00')]]);
  });
  it('C3: another day only looked at, then the row closed: the time that stands is the one that is booked', async () => {
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-time');
    await p.press('time-day-2027-01-19');
    await p.press('book-time');
    expect(p.button()).toBe(BOOK);
    await p.press('book-press');
    expect(presses()[0].starts).toEqual([iso('18 9:00')]);
  });
});

describe('LS D: a lost answer, and what the server holds', () => {
  it('D1: booked and lost: another client and back again: the page says whose it is and books nothing more', async () => {
    const { held, take } = keeper();
    book = async (b) => { await take(b); throw offline(); };
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press');
    await p.press('book-client');
    await p.press('book-client-ana');
    expect([p.line(), p.button()]).toEqual(['Jordan has 9:00 AM.', `(${BOOK})`]);
    await p.press('book-client');
    await p.press('book-client-jordan');
    expect([p.line(), p.button(), held.size]).toEqual(['Jordan has 9:00 AM.', `(${BOOK})`, 1]);
  });
  it('D2: booked and lost twice, then found: one booking, and the page says Booked', async () => {
    const { held, take } = keeper();
    let lost = 2;
    book = async (b) => { const answer = await take(b); if (lost-- > 0) throw offline(); return answer; };
    const p = await mount({ clientId: 'jordan' });
    for (let i = 0; i < 3; i++) await p.press('book-press');
    expect([held.size, p.there('coach-booked'), p.has('Jordan was told.')]).toEqual([1, true, true]);
  });
  it('D3: lost at the request: the second press books it, once', async () => {
    const { held, take } = keeper();
    let lost = 1;
    book = async (b) => { if (lost-- > 0) throw offline(); return take(b); };
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press');
    expect(held.size).toBe(0);
    await p.press('book-press');
    expect([held.size, p.there('coach-booked')]).toEqual([1, true]);
  });
  it('D4: booked and lost, then a different time: two sessions stand, and the page has said nothing of the first (what is there today)', async () => {
    const { held, take } = keeper();
    let lost = 1;
    book = async (b) => { const answer = await take(b); if (lost-- > 0) throw offline(); return answer; };
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press');
    await p.press('book-time');
    await p.time(18, '10:00');
    expect([p.said(), p.line(), p.button()]).toEqual([null, null, 'Book Mon, Jan 18, 10:00 AM']);
    await p.press('book-press');
    expect(held.size).toBe(2);
  });
  it('D5: Time opened and closed after a lost answer: the words and the id stay', async () => {
    const { held, take } = keeper();
    let lost = 1;
    book = async (b) => { const answer = await take(b); if (lost-- > 0) throw offline(); return answer; };
    const p = await mount({ clientId: 'jordan' });
    open.strength = ['18 10:00']; // the server has it by now
    await p.press('book-press');
    await p.press('book-time');
    await p.press('book-time');
    expect([p.said(), p.button()]).toEqual([expect.stringMatching(DROPPED), BOOK]);
    await p.press('book-press');
    expect([held.size, p.there('coach-booked')]).toEqual([1, true]);
  });
});

describe('LS E: refusals and the way on', () => {
  it('E1: just taken, and the row Time closed again by hand: the button does not book the taken time', async () => {
    book = async () => { throw refused(409, 'SLOT_TAKEN'); };
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press');
    await p.press('book-time');
    expect([p.opened(), p.button(), p.said()]).toEqual([[], '(Pick a time)', '9:00 AM was just taken. Pick a different time.']);
    await p.press('book-press');
    expect(presses()).toHaveLength(1);
    await p.press('book-client');
    await p.press('book-client-ana');
    expect([p.opened(), p.button()]).toEqual([['time'], '(Pick a time)']);
  });
  it('E2: just taken twice in a row, each with its own words', async () => {
    book = async () => { throw refused(409, 'SLOT_TAKEN'); };
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press');
    await p.time(18, '10:00');
    await p.press('book-press');
    expect([p.said(), p.opened(), new Set(presses().map((b) => b.id)).size]).toEqual(['10:00 AM was just taken. Pick a different time.', ['time'], 2]);
    book = booked;
    await p.time(19, '9:00');
    await p.press('book-press');
    expect(p.there('coach-booked')).toBe(true);
  });
  it('E3: the suggested type was archived meanwhile: what does the page show next to its words', async () => {
    book = async () => { kinds = kinds.map((k) => (k.id === 'strength' ? { ...k, archived_at: '2027-01-13' } : k)); throw refused(400, 'SESSION_TYPE_UNAVAILABLE'); };
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press', 1500);
    expect([p.said(), p.rows()[1], p.button()]).toEqual(['This appointment type is archived. Pick another one.', 'Session, Form review, 45 min', 'Book Thu, Jan 14, 8:00 AM']);
  });
  it.each([[401, undefined], [403, undefined], [404, undefined], [409, undefined], [429, undefined], [400, undefined]])('E4: %i without a code: words, the choice stays, and the row can be changed', async (status) => {
    book = async () => { throw refused(status); };
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press');
    expect([typeof p.said(), p.button()]).toEqual(['string', BOOK]);
    expect(p.said()).not.toMatch(/!|\b(we|us|our)\b/i);
    process.stdout.write(`E4 ${status}: ${p.said()}\n`);
  });
  it('E5: the look is refused for one client; another one is looked at anew and can be booked', async () => {
    look = async (q) => { if (q.client_id === 'jordan') throw refused(403, 'COACH_NOT_BOOKABLE'); return dates(q); };
    const p = await mount({ clientId: 'jordan' });
    expect(p.line()).toBe('This client cannot book sessions with you.');
    await p.press('book-client');
    await p.press('book-client-ana');
    expect([p.line(), p.button()]).toEqual([null, BOOK]);
    await p.press('book-press');
    expect(presses()[0].client_id).toBe('ana');
  });
  it('E6: only a welcome call: it is not suggested, and the row Session opens for it', async () => {
    kinds = [kinds[1]];
    const p = await mount({ clientId: 'jordan' });
    expect([p.opened(), looks()]).toEqual([['kind'], []]);
    process.stdout.write(`E6 rows: ${JSON.stringify(p.rows())} button ${p.button()}\n`);
    await p.press('book-kind-hello');
    expect(p.button()).toBe('Book Fri, Jan 15, 9:00 AM');
  });
  it('E7: Back while it is on its way, and it is refused then: nothing throws', async () => {
    let go: () => void = () => undefined;
    book = () => new Promise((_d, fail) => { go = () => fail(refused(409, 'SLOT_TAKEN')); });
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press', 0);
    await fireEvent.press(p.view.getByLabelText('Back'));
    await p.view.rerender(<QueryClientProvider client={p.client}><View /></QueryClientProvider>);
    await act(async () => go());
    await wait();
    expect(p.navigation.goBack).toHaveBeenCalledTimes(1);
  });
  it('E8: a list of open times that did not load, tried again: a time can be picked and booked', async () => {
    const server = get.getMockImplementation()!;
    let down = true;
    get.mockImplementation((path: string, o: never) => (down && String(path).includes('open-slots') ? Promise.reject(offline()) : server(path, o)));
    const p = await mount({ clientId: 'jordan' });
    down = false;
    await p.press('time-error-retry');
    await p.time(18, '9:00');
    await p.press('book-press');
    expect(presses()[0].starts).toEqual([iso('18 9:00')]);
  });
});

describe('LS F: names', () => {
  it('F1: two clients of the same name can be told apart in the list', async () => {
    clients = [{ id: 'j1', name: 'Jordan Fox', email: 'jordan.a@example.com' }, { id: 'j2', name: 'Jordan Fox', email: 'jordan.b@example.com' }];
    const p = await mount();
    const [a, b] = p.view.getAllByRole('radio').map((n) => n.props.accessibilityLabel);
    expect(a).not.toBe(b);
  });
  it('F2: a name with an accent is found by its plain letters', async () => {
    clients = Array.from({ length: 9 }, (_, i) => person(`c${i}`, `Client ${i}`));
    clients.push(person('jose', 'Jos\u00e9 Ruiz'));
    const p = await mount();
    await fireEvent.changeText(p.view.getByTestId('book-search'), 'jose');
    expect(p.there('book-client-jose')).toBe(true);
  });
});

describe('LS G: laid out by the phone, the button in sight in each state', () => {
  const end = (q: Placed) => q.y + q.height;
  const at = (all: Placed[], testID: string) => all.find((q) => q.part.props.testID === testID)!;
  // Between the clock and the tabs: 667 less 20 and 64, 844 less 47 and 98, 568 less 20 and 58.
  const PHONES = [[375, 583], [390, 699], [320, 490]].flatMap(([width, room]) => [1, 1.3, 2].map((scale) => [width, room, scale] as const));
  it.each(PHONES)('G: %i wide, %i high, text at %d', async (width, room, scale) => {
    const over: string[] = [];
    const p = await mount({ clientId: 'jordan' }, [width, room, scale]);
    const check = (state: string) => {
      const all = p.lay();
      const [b, s, area] = [at(all, 'book-press') ?? at(all, 'book-done'), at(all, 'book-said'), at(all, 'coach-book-scroll') ?? at(all, 'coach-booked-scroll')];
      const line = `${width}@${scale} ${state}: button ${Math.round(b.y)}..${Math.round(end(b))} of ${room}, page ${Math.round(area.height)} high${s ? `, words ${Math.round(s.y)}..${Math.round(end(s))}` : ''}`;
      process.stdout.write(`G ${line}\n`);
      if (end(b) > room + 0.5 || (s && s.y < -0.5) || b.y < 0) over.push(line);
    };
    check('filled in');
    await p.press('book-time');
    check('Time open');
    await p.press('book-time');
    book = async () => { throw offline(); };
    await p.press('book-press');
    check('dropped');
    book = async () => { throw refused(503, 'CALENDAR_BUSY'); };
    await p.press('book-press');
    check('busy');
    book = async () => { throw refused(409, 'SLOT_TAKEN'); };
    await p.press('book-press');
    check('just taken');
    book = booked;
    await p.time(18, '10:00');
    await p.press('book-press');
    check('booked');
    expect(over).toEqual([]);
  });
});
