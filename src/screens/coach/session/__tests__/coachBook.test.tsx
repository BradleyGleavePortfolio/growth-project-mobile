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

describe('2, 3: the page, with everything but the client filled in', () => {
  it('2, 6: from the client\u2019s file: three rows, the client\u2019s own clock, and one press books', async () => {
    const p = await mount({ clientId: 'jordan' });
    expect(p.has('Book a session')).toBe(true);
    expect(p.rows()).toEqual(['Client, Jordan Fox', 'Session, Strength session, 60 min', MON]);
    expect(p.texts('book-card')).toEqual(['Client', 'Jordan Fox', 'Session', 'Strength session', '60 min', 'Time', 'Mon, Jan 18 \u00B7 9:00 AM', '12:00 PM for Jordan']);
    expect([p.opened(), p.button(), p.has('Jordan will be told.')]).toEqual([[], BOOK, true]);
    await p.press('book-press');
    expect(presses()).toHaveLength(1);
  });

  it.each<[string, string | null]>([['the client\u2019s zone is not known', null], ['both clocks say the same', 'America/Los_Angeles']])('2: %s: no second clock', async (_name, theirs) => {
    zone = theirs;
    const p = await mount({ clientId: 'jordan' });
    expect(p.rows()[2]).toBe('Time, Mon, Jan 18, 9:00 AM');
  });

  it.each<[string, string | undefined, string, string]>([
    ['no start: the first open time from tomorrow on', undefined, 'Mon, Jan 18, 9:00 AM', iso('14')], ['a day', '2027-01-19', 'Tue, Jan 19, 9:00 AM', iso('19')],
    ['today', '2027-01-13', 'Wed, Jan 13, 4:00 PM', NOW.toISOString()], ['a day that is gone', '2027-01-04', 'Wed, Jan 13, 4:00 PM', NOW.toISOString()],
    ['a moment that is gone', iso('12 9:00'), 'Wed, Jan 13, 4:00 PM', NOW.toISOString()],
  ])('3: %s', async (_name, startAt, words, from) => {
    const p = await mount({ clientId: 'jordan', startAt });
    expect([p.button(), slots().map((q) => [q.from, q.session_type_id])]).toEqual([`Book ${words}`, [[from, 'strength']]]);
  });

  it('3: a whole moment is that very time, also outside the hours; the open times are not asked for', async () => {
    states[iso('18 6:15')] = { state: 'outside_hours' };
    const p = await mount({ clientId: 'jordan', startAt: iso('18 6:15') });
    expect([p.button(), p.line(), slots()]).toEqual(['Book Mon, Jan 18, 6:15 AM', 'Outside your hours.', []]);
  });

  it('3: a day beyond the next 14: the list opens there', async () => {
    open.strength.push('29 9:00');
    const p = await mount({ clientId: 'jordan', startAt: '2027-01-28' });
    expect(p.button()).toBe('Book Fri, Jan 29, 9:00 AM');
    await p.press('book-time');
    expect(slots().map((q) => q.from)).toEqual([iso('28'), iso('28')]);
  });

  it('3: opened without a client that row stands open; with one client in the roster it is that one', async () => {
    const p = await mount();
    expect([p.opened(), p.button(), looks(), p.has(/will be told/)]).toEqual([['client'], '(Pick a client)', [], false]);
    await p.view.unmount();
    clients = [clients[1]];
    const one = await mount();
    expect([one.opened(), one.rows()[0], one.button()]).toEqual([[], 'Client, Jordan Fox', BOOK]);
  });

  it('3: the client of the file is no longer in the roster: nobody else is put in that place', async () => {
    clients = [clients[0]];
    const p = await mount({ clientId: 'jordan' });
    expect([p.opened(), p.button(), looks()]).toEqual([['client'], '(Pick a client)', []]);
    await p.press('book-client-ana');
    expect(p.button()).toBe(BOOK);
  });

  it('3: what was suggested stays: another open time does not come under the finger', async () => {
    const p = await mount({ clientId: 'jordan' });
    open.strength = ['14 7:00', '18 9:00'];
    await wait(120_000);
    expect([p.button(), slots()]).toEqual([BOOK, [expect.anything()]]);
  });
});

describe('4: one thing at a time', () => {
  it('a row opens in its place and closes the others; a choice closes it, and the next row without a value opens', async () => {
    open.strength = [];
    const p = await mount();
    await p.press('book-kind');
    expect([p.opened(), p.there('book-client-jordan')]).toEqual([['kind'], false]);
    await p.press('book-client');
    expect(p.opened()).toEqual(['client']);
    await p.press('book-client');
    expect([p.opened(), p.rows()[0]]).toEqual([[], 'Client, Pick a client']);
    await p.press('book-client');
    await p.press('book-client-jordan');
    // No open time in 14 days: nothing is suggested, the row stands open, and any other time is the way.
    expect([p.opened(), p.rows()[2], p.button()]).toEqual([['time'], 'Time', '(Pick a time)']);
    expect([p.has('No open times in the next 14 days.'), looks()]).toEqual([true, []]);
    await p.wheels('20 7:00');
    expect([p.opened(), p.button()]).toEqual([[], 'Book Wed, Jan 20, 7:00 AM']);
  });

  it('a second tap of a double tap does nothing: the card lies under a cover for a moment after each tap', async () => {
    const p = await mount({ clientId: 'jordan' });
    const covered = () => p.covered('book-card');
    expect(covered()).toBe(false);
    await p.press('book-time', 100);
    expect(covered()).toBe(true);
    await wait(400);
    expect(covered()).toBe(false);
    await p.wheels('20 7:00', false);
    await p.press('time-wheels-done', 100);
    expect([p.opened(), covered()]).toEqual([[], true]);
  });

  it('a screen reader hears a row as one button with what it says and whether it is open', async () => {
    const p = await mount({ clientId: 'jordan' });
    const heard = () => { const { accessibilityRole, accessibilityLabel, accessibilityState } = p.view.getByTestId('book-client').props; return [accessibilityRole, accessibilityLabel, accessibilityState.expanded]; };
    expect(heard()).toEqual(['button', 'Client, Jordan Fox', false]);
    await p.press('book-client');
    expect([heard()[2], p.view.getByTestId('book-client-jordan').props.accessibilityState, p.view.getByTestId('book-client-ana').props.accessibilityState]).toEqual([true, { checked: true, disabled: false }, { checked: false, disabled: false }]);
  });

  it('the clients: a search from eight names on, over a list of 200 too', async () => {
    for (const [length, searched] of [[7, false], [8, true]] as const) {
      clients = Array.from({ length }, (_, i) => person(`c${i}`, `Client ${i}`));
      const few = await mount();
      expect([length, few.there('book-search')]).toEqual([length, searched]);
      await few.view.unmount();
    }
    clients = Array.from({ length: 200 }, (_, i) => person(`c${i}`, `Client ${i}`));
    const p = await mount();
    await fireEvent.changeText(p.view.getByTestId('book-search'), ' client 19');
    expect(p.view.getAllByRole('radio').map((n) => n.props.accessibilityLabel)).toEqual(['Client 19', ...Array.from({ length: 10 }, (_, i) => `Client 19${i}`)]);
    await fireEvent.changeText(p.view.getByTestId('book-search'), 'zoe ');
    expect(p.has('No clients match "zoe".')).toBe(true);
    await fireEvent.changeText(p.view.getByTestId('book-search'), '199');
    await p.press('book-client-c199');
    expect([p.rows()[0], p.opened(), p.button()]).toEqual(['Client, Client 199', [], BOOK]);
  });

  it('the clients: while they are read, when they do not load, and when there are none', async () => {
    roster.mockImplementation(never);
    const p = await mount();
    expect([p.there('book-clients-loading'), p.has('No clients yet.')]).toEqual([true, false]);
    await p.view.unmount();
    roster.mockRejectedValue(offline());
    const failed = await mount({ clientId: 'jordan' });
    expect([failed.opened(), failed.has('Your clients could not load. Check your connection, then try again.'), failed.has('No clients yet.')]).toEqual([['client'], true, false]);
    roster.mockImplementation(async () => clients);
    await failed.press('book-clients-error-retry');
    expect(failed.button()).toBe(BOOK);
    await failed.view.unmount();
    clients = [];
    const none = await mount();
    expect([none.has('No clients yet.'), none.button()]).toEqual([true, '(Pick a client)']);
  });

  it('the kinds with their minutes, without the archived one; another kind has its own first time, a time the coach chose stays', async () => {
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-kind');
    expect(p.view.getAllByRole('radio').map((n) => n.props.accessibilityLabel)).toEqual(['Welcome call, 20 min', 'Strength session, 60 min', 'Form review, 45 min']);
    await p.press('book-kind-form');
    expect([p.rows()[1], p.button()]).toEqual(['Session, Form review, 45 min', 'Book Thu, Jan 14, 8:00 AM']);
    await p.press('book-time');
    await p.time(18, '9:00');
    await p.press('book-kind');
    await p.press('book-kind-strength');
    expect([p.rows()[1], p.button()]).toEqual(['Session, Strength session, 60 min', BOOK]);
  });

  it('the kinds: "Loading" while they are read, their own words when they do not load, never "none"', async () => {
    const server = get.getMockImplementation()!;
    const answer = (run: () => Promise<unknown>) => get.mockImplementation((path: string, o: never) => (String(path).includes('session-types') ? run() : server(path, o)));
    answer(never);
    const p = await mount({ clientId: 'jordan' });
    expect([p.rows(), p.has('No appointment types yet.')]).toEqual([['Client, Jordan Fox', 'Session, Loading', 'Time, Loading'], false]);
    await p.view.unmount();
    answer(async () => { throw offline(); });
    const failed = await mount({ clientId: 'jordan' });
    expect([failed.has('Your appointment types could not load. Check your connection, then try again.'), failed.has('No appointment types yet.'), failed.button()]).toEqual([true, false, '(Pick a time)']);
    answer(async () => ({ data: kinds }));
    await failed.press('book-kinds-error-retry');
    expect(failed.button()).toBe(BOOK);
  });

  it('no kinds after a finished read: "Add one" is the way, and back from there the list is read again', async () => {
    kinds = [kinds[0]];
    const p = await mount();
    expect([p.has('No appointment types yet.'), p.button()]).toEqual([true, '(Pick a client)']);
    await p.press('book-client-jordan');
    expect([p.button(), ['kind', 'time'].map((row) => p.view.getByTestId(`book-${row}`).props.accessibilityRole)]).toEqual(['(Pick a time)', [undefined, undefined]]); // no dead button
    await p.press('book-add-kind');
    expect(p.navigation.navigate).toHaveBeenCalledWith('CoachAppointmentTypes', { coachId: 'coach-1' });
    kinds = [type('strength', 'Strength session')];
    await p.focus('blur');
    await p.focus('focus');
    await wait(400);
    expect([p.has('No appointment types yet.'), p.button()]).toEqual([false, BOOK]);
  });

  it('the open times do not load: nothing is suggested and the row says so', async () => {
    const server = get.getMockImplementation()!;
    get.mockImplementation((path: string, o: never) => (String(path).includes('open-slots') ? Promise.reject(offline()) : server(path, o)));
    const p = await mount({ clientId: 'jordan' });
    expect([p.opened(), p.there('time-error'), p.button()]).toEqual([['time'], true, '(Pick a time)']);
  });
});

describe('5: the look before the press', () => {
  it('5, 11: it asks once for one date, 300 ms after the last tap', async () => {
    const p = await mount({ clientId: 'jordan' }, undefined, 0);
    await wait(250);
    expect([looks(), p.button()]).toEqual([[], `(${BOOK})`]);
    await wait(100);
    const ask = { client_id: 'jordan', session_type_id: 'strength', start_at: iso('18 9:00'), count: 1 };
    expect([looks(), p.button()]).toEqual([[ask], BOOK]);
    await p.press('book-client', 0);
    await p.press('book-client-ana', 100);
    await p.press('book-client', 0);
    await p.press('book-client-leo', 299);
    expect([looks().length, p.button()]).toEqual([1, `(${BOOK})`]);
    await wait(60_000);
    expect([looks(), p.button()]).toEqual([[ask, { ...ask, client_id: 'leo' }], BOOK]);
  });

  it.each<[string, Partial<BookingDate>, string | null, boolean]>([
    ['open', {}, null, true], ['outside the hours', { state: 'outside_hours' }, 'Outside your hours.', true], ['a day off', { state: 'time_off' }, 'This is your time off.', true],
    ['taken', { state: 'taken', skipped: true, taken_by: { client_name: 'Ana Reyes', start_at: iso('18 9:00'), end_at: later('18 9:00') } }, 'Ana has 9:00 AM.', false],
    ['taken, without a name', { state: 'taken', skipped: true, taken_by: { client_name: null, start_at: iso('18 9:00'), end_at: later('18 9:00') } }, 'Another session is there.', false],
  ])('%s', async (_name, state, line, can) => {
    states[iso('18 9:00')] = state;
    const p = await mount({ clientId: 'jordan' });
    expect([p.line(), p.button(), aloud.mock.calls.flat()]).toEqual([line, can ? BOOK : `(${BOOK})`, line ? [line] : []]); // read aloud once
    await p.press('book-press');
    expect(presses()).toHaveLength(can ? 1 : 0);
  });

  it('LO-1261-r1 B1: some hours of the day are off and the rest of it is open: the page does not call it a day off', async () => {
    // The server answers time_off for a blocked piece of hours too (server test/coach-booking-dates.spec.ts, "a blocked piece over a part of it").
    open.strength = ['18 13:00', '18 14:00'];
    states[iso('18 9:00')] = { state: 'time_off' };
    const p = await mount({ clientId: 'jordan', startAt: iso('18 9:00') });
    expect([p.line() !== null, p.button()]).toEqual([true, BOOK]); // it is said, and it can be booked
    expect(p.line()).not.toMatch(/day off/i);
  });

  it('the old line stays, pale, while it asks and the button waits; an answer to an older choice never lands on a newer one', async () => {
    states[iso('18 9:00')] = { state: 'outside_hours' };
    const p = await mount({ clientId: 'jordan' });
    expect([p.line(), p.pale()]).toEqual(['Outside your hours.', false]);
    const answers: Record<string, () => void> = {};
    look = (q) => new Promise((done) => { answers[q.start_at] = () => done(dates(q)); });
    states[iso('18 10:00')] = { state: 'taken', skipped: true };
    await p.press('book-time');
    await p.time(18, '10:00');
    expect([p.line(), p.pale(), p.button()]).toEqual(['Outside your hours.', true, '(Book Mon, Jan 18, 10:00 AM)']);
    await p.press('book-time');
    await p.time(19, '9:00');
    await act(async () => answers[iso('18 10:00')]());
    await wait();
    expect([p.line(), p.pale(), p.button()]).toEqual(['Outside your hours.', true, '(Book Tue, Jan 19, 9:00 AM)']);
    expect(aloud.mock.calls.flat()).toEqual(['Outside your hours.']); // the old line is not read out again
    await act(async () => answers[iso('19 9:00')]());
    await wait();
    expect([p.line(), p.button()]).toEqual([null, 'Book Tue, Jan 19, 9:00 AM']);
  });

  it('the client is changed while the dates are read: the answer about the other one gives no clock and no button', async () => {
    look = (q) => (q.client_id === 'jordan' ? dates(q) : never());
    const p = await mount({ clientId: 'jordan' });
    expect(p.rows()[2]).toBe(MON);
    await p.press('book-client');
    await p.press('book-client-ana');
    expect([p.rows()[2], p.button()]).toEqual(['Time, Mon, Jan 18, 9:00 AM', `(${BOOK})`]);
  });

  it('the read fails: it says so under the row, and Try again asks for the same', async () => {
    look = async () => { throw offline(); };
    const p = await mount({ clientId: 'jordan' });
    expect([p.has('The time could not be checked.'), p.button()]).toEqual([true, `(${BOOK})`]);
    look = never;
    await p.press('book-look-error-retry');
    expect([p.has('The time could not be checked.'), p.button()]).toEqual([true, `(${BOOK})`]);
    await p.view.unmount();
    look = async () => { throw refused(500); };
    const again = await mount({ clientId: 'jordan' });
    look = dates;
    await again.press('book-look-error-retry');
    expect([again.has('The time could not be checked.'), again.button()]).toEqual([false, BOOK]);
    expect(looks().every((q) => JSON.stringify(q) === JSON.stringify(looks()[0]))).toBe(true);
  });

  it.each([['COACH_NOT_BOOKABLE', 403, 'This client cannot book sessions with you.'], ['WELCOME_ALREADY_BOOKED', 409, 'This client has a welcome call already.'], ['SESSION_IN_PAST', 400, 'Pick a time at least 5 minutes from now.']])(
    'the server refuses the look with %s: its own words, and no Try again that cannot help', async (code, status, words) => {
      look = async () => { throw refused(status, code); };
      const p = await mount({ clientId: 'jordan' });
      expect([p.line(), p.there('book-look-error'), p.button()]).toEqual([words, false, `(${BOOK})`]);
    });

  it('10: a server without the route', async () => {
    look = async () => { throw refused(404); };
    const p = await mount({ clientId: 'jordan' });
    expect([p.line(), p.has('The time could not be checked.'), p.button()]).toEqual(['Booking is not available yet.', false, `(${BOOK})`]);
    await p.press('book-press');
    expect(presses()).toEqual([]);
  });
});

describe('7: one press, one booking', () => {
  const BODY = { id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f-]{27}$/), client_id: 'jordan', session_type_id: 'strength', starts: [iso('18 9:00')] };

  it('7, 11: ten presses send one request, field by field, with the start the server gave back; the rows wait', async () => {
    let answer: () => void = () => undefined;
    look = async (q) => ({ ...(await dates(q)), dates: [{ ...(await dates(q)).dates[0], start_at: '2027-01-18T17:00:00Z' }] });
    book = (b) => new Promise((done) => { answer = () => done(booked(b)); });
    const p = await mount({ clientId: 'jordan' });
    const button = p.view.getByTestId('book-press');
    await act(async () => { for (let i = 0; i < 5; i++) await fireEvent.press(button); }); // before the page is drawn again
    for (let i = 0; i < 5; i++) await fireEvent.press(p.view.getByTestId('book-press'));
    expect(post.mock.calls).toEqual([['/scheduling/coach/bookings', { ...BODY, starts: ['2027-01-18T17:00:00Z'] }]]);
    expect([p.view.getByTestId('book-press').props.accessibilityState, p.view.getByTestId('book-client').props.accessibilityState.disabled]).toEqual([expect.objectContaining({ busy: true }), true]);
    await act(async () => answer());
    await wait();
    expect(p.there('coach-booked')).toBe(true);
  });

  it('a lost answer: the same id and the same start again, and the first answer is the booking', async () => {
    const held = new Map<string, Body>();
    let lost = 2;
    book = async (b) => { held.set(b.id, held.get(b.id) ?? b); if (lost-- > 0) throw offline(); return booked(held.get(b.id)!); };
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press');
    expect([p.said(), p.button(), aloud.mock.calls.flat()]).toEqual(['The connection dropped. Tap again to see whether it was booked. It is never booked twice.', BOOK, ['The connection dropped. Tap again to see whether it was booked. It is never booked twice.']]);
    await p.press('book-press');
    await p.press('book-press');
    expect([p.there('coach-booked'), held.size, new Set(presses().map((b) => JSON.stringify(b))).size, presses().length]).toEqual([true, 1, 1, 3]);
  });

  it('a new id after each kind of change, and none for a row that is only opened or the same choice again', async () => {
    book = async () => { throw offline(); };
    const p = await mount({ clientId: 'jordan' });
    const send = async () => { await p.press('book-press'); return presses()[presses().length - 1].id; };
    const ids = [await send()];
    await p.press('book-client');
    await p.press('book-client-jordan');
    await p.press('book-time');
    await p.time(18, '9:00');
    expect([await send(), p.said()]).toEqual([ids[0], expect.stringContaining('dropped')]);
    await p.press('book-client');
    await p.press('book-client-ana');
    expect(p.said()).toBeNull();
    ids.push(await send());
    await p.press('book-client');
    await p.press('book-client-jordan');
    ids.push(await send());
    await p.press('book-kind');
    await p.press('book-kind-form');
    ids.push(await send());
    await p.press('book-time');
    await p.time(14, '8:00');
    ids.push(await send());
    expect([new Set(ids).size, presses()[presses().length - 1]]).toEqual([5, { id: ids[4], client_id: 'jordan', session_type_id: 'form', starts: [iso('14 8:00')] }]);
  });

  it('a lost answer, another client chosen and the first one again: still the same press, so its first answer is the booking', async () => {
    book = async () => { throw offline(); };
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press');
    for (const client of ['ana', 'jordan']) { await p.press('book-client'); await p.press(`book-client-${client}`); }
    book = booked;
    await p.press('book-press');
    expect([presses()[0], p.there('coach-booked')]).toEqual([presses()[1], true]);
  });

  it('the kind goes from the list after a lost answer: what is suggested in its place is another press', async () => {
    book = async () => { throw offline(); };
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press');
    kinds = kinds.filter((k) => k.id !== 'strength');
    await p.focus('blur');
    await p.focus('focus');
    await wait(400);
    await p.press('book-press');
    expect([presses().map((b) => b.session_type_id), presses()[0].id === presses()[1].id]).toEqual([['strength', 'form'], false]);
  });

  it('just taken: nothing is booked, the row Time opens with that time dim, and the next press has a new id', async () => {
    book = async (b) => { throw refused(409, 'SLOT_TAKEN', { starts: b.starts }); };
    const p = await mount({ clientId: 'jordan' });
    for (let i = 0; i < 2; i++) await p.press('book-client'); // looked at and closed again
    await p.press('book-press');
    expect([p.said(), p.opened(), p.button(), p.has('Jordan will be told.')]).toEqual(['9:00 AM was just taken. Pick a different time.', ['time'], '(Pick a time)', false]);
    const dim = p.view.getByTestId(`time-${iso('18 9:00')}`).props;
    expect([dim.accessibilityLabel, dim.accessibilityState.disabled]).toEqual(['9:00 AM, just taken', true]);
    book = booked;
    await p.time(18, '10:00');
    expect([p.said(), p.button()]).toEqual([null, 'Book Mon, Jan 18, 10:00 AM']);
    await p.press('book-press');
    expect([presses()[0].id === presses()[1].id, presses()[1].starts, p.there('coach-booked')]).toEqual([false, [iso('18 10:00')], true]);
  });

  it('just taken, and the same time picked again on the wheels: it is looked at anew, and pressed anew when it is free by then', async () => {
    book = async () => { throw refused(409, 'SLOT_TAKEN'); };
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press');
    await p.wheels('18 9:00');
    expect([looks().length, p.line(), p.button()]).toEqual([2, null, BOOK]);
    await p.press('book-press');
    expect([presses().length, presses()[0].id === presses()[1].id]).toEqual([2, false]);
    states[iso('18 9:00')] = { state: 'taken', skipped: true, taken_by: { client_name: 'Leo Park', start_at: iso('18 9:00'), end_at: later('18 9:00') } };
    await p.wheels('18 9:00');
    expect([looks().length, p.line(), p.button()]).toEqual([3, 'Leo has 9:00 AM.', `(${BOOK})`]);
  });

  it.each([
    ['COACH_NOT_BOOKABLE', 403, 'This client cannot book sessions with you.'], ['WELCOME_ALREADY_BOOKED', 409, 'This client has a welcome call already.'], ['SESSION_IN_PAST', 400, 'Pick a time at least 5 minutes from now.'],
    ['BEYOND_BOOKING_HORIZON', 400, 'Pick a date within the next year.'], ['SESSION_TYPE_UNAVAILABLE', 400, 'This appointment type is archived. Pick another one.'],
    ['CALENDAR_BUSY', 503, 'Your calendar is busy saving other changes right now. Wait a few seconds, then try again.'],
  ])('%s: its words, and what was chosen stays', async (code, status, words) => {
    book = async () => { throw refused(status, code); };
    const p = await mount({ clientId: 'jordan' });
    const rows = p.rows();
    await p.press('book-press');
    expect([p.said(), p.rows(), p.opened(), p.button()]).toEqual([words, rows, [], BOOK]);
    await p.press('book-press');
    expect(presses()[0]).toEqual(presses()[1]);
  });

  it('a page of a network instead of an answer is no booking and no refusal', async () => {
    post.mockResolvedValueOnce({ data: '<html>' });
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press');
    expect(p.said()).toContain('The connection dropped.');
    await p.press('book-press');
    expect([p.there('coach-booked'), presses()[0].id === presses()[1].id]).toEqual([true, true]);
  });

  it('a time that looks chosen is chosen: with the row Time open the button names it and books it', async () => {
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-time');
    expect([p.opened(), p.view.getByTestId(`time-${iso('18 9:00')}`).props.accessibilityState.checked, p.button()]).toEqual([['time'], true, BOOK]);
    await p.press('book-press');
    expect([presses().length, p.there('coach-booked')]).toEqual([1, true]);
  });

  it('while the coach is picking a time the button books nothing: wheels that wait for Done are never passed over', async () => {
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-time');
    await p.wheels('20 7:00', false);
    expect(p.button()).toBe('(Pick a time)');
    await p.press('book-press');
    expect(presses()).toEqual([]);
    await p.press('time-wheels-done');
    expect(p.button()).toBe('Book Wed, Jan 20, 7:00 AM');
    await p.press('book-time');
    await p.press('book-time');
    expect(p.button()).toBe('Book Wed, Jan 20, 7:00 AM');
  });

  it('a client without a name, and one of 60 letters', async () => {
    clients = [{ id: 'jordan', name: 'jo@example.com', email: 'jo@example.com' }, person('long', `${'Maximilian'.repeat(4)} ${'Konstantin'.repeat(2)}`)];
    const p = await mount({ clientId: 'jordan' });
    expect([p.rows()[0], p.rows()[2], p.has('Your client will be told.')]).toEqual(['Client, jo@example.com', 'Time, Mon, Jan 18, 9:00 AM, 12:00 PM for your client', true]);
    await p.press('book-press');
    expect(p.texts('booked-card')).toContain('Your client was told.');
  });
});

describe('8: booked, on the same page', () => {
  it('says what was booked and that the client was told; Done and Back go to where the coach came from', async () => {
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press');
    expect(p.has('Booked')).toBe(true);
    expect(p.texts('booked-card')).toEqual(['Mon, Jan 18, 9:00 AM', 'Jordan \u00B7 Strength session', 'Jordan was told.', 'No call link yet. Add it in the week.']);
    expect([p.there('book-card'), p.there('book-press'), aloud.mock.calls.flat()]).toEqual([false, false, ['Booked. Mon, Jan 18, 9:00 AM. Jordan was told.']]);
    await p.press('book-done');
    await fireEvent.press(p.view.getByLabelText('Back'));
    expect([p.navigation.goBack.mock.calls.length, presses().length]).toEqual([2, 1]);
  });

  it('the second tap of a double tap on the button takes neither Done nor Book another, which come under it', async () => {
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press', 100);
    expect([p.covered('book-done'), p.covered('book-another')]).toEqual([true, true]);
    await wait(400);
    expect([p.covered('book-done'), p.covered('book-another')]).toEqual([false, false]);
  });

  it('says nothing of a call link that is there', async () => {
    link = 'ready';
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press');
    expect(p.has(/call link/)).toBe(false);
  });

  it('"Book another" keeps the kind only, and the time that was just booked is not suggested again', async () => {
    const p = await mount({ clientId: 'jordan', startAt: iso('19 9:00') });
    await p.press('book-kind');
    await p.press('book-kind-form');
    await p.press('book-press');
    open.form = ['18 9:00'];
    await p.press('book-another');
    expect([p.opened(), p.rows()[1], p.rows()[2], p.button()]).toEqual([['client'], 'Session, Form review, 45 min', 'Time, Mon, Jan 18, 9:00 AM', '(Pick a client)']);
    await p.press('book-client-ana');
    await p.press('book-press');
    expect([presses()[1].client_id, presses()[0].id === presses()[1].id]).toEqual(['ana', false]);
  });

  it.each<[string, () => Promise<unknown>, boolean]>([
    ['it is booked', async () => ({ count: 1, last_start_at: '', session: { id: 'x', start_at: iso('18 9:00') } }), true],
    ['nobody knows', async () => { throw offline(); }, true], ['it was refused', async () => { throw refused(409, 'SLOT_TAKEN'); }, false],
  ])('the week, the month, the lists and the open times are read again: %s', async (_name, run, all) => {
    book = run;
    const p = await mount({ clientId: 'jordan' });
    const key = (...rest: unknown[]) => ['scheduling', ...rest];
    const lists = [key('sessions', 'me', 'calendar', 'a', 'b'), key('sessions', 'me', { limit: 50 }), key('myCoaches'), key('openSlots', 'coach-1', 'x')];
    for (const queryKey of lists) p.client.setQueryData(queryKey, {});
    await p.press('book-press');
    expect(lists.map((queryKey) => !!p.client.getQueryState(queryKey)?.isInvalidated)).toEqual([all, all, all, true]);
  });

  it('Back in the middle of the request: the booking goes on, and the week is read again when it is through', async () => {
    let answer: () => void = () => undefined;
    book = (b) => new Promise((done) => { answer = () => done(booked(b)); });
    const p = await mount({ clientId: 'jordan' });
    p.client.setQueryData(['scheduling', 'sessions', 'me', 'calendar'], {});
    await p.press('book-press');
    await fireEvent.press(p.view.getByLabelText('Back'));
    await p.view.rerender(<QueryClientProvider client={p.client}><View /></QueryClientProvider>);
    await act(async () => answer());
    await wait();
    expect([p.navigation.goBack.mock.calls.length, p.client.getQueryState(['scheduling', 'sessions', 'me', 'calendar'])?.isInvalidated]).toEqual([1, true]);
  });
});

it('11: nothing of the weekly booking is drawn', async () => {
  const p = await mount({ clientId: 'jordan' });
  expect(p.has(/repeat|every week|soon|times/i)).toBe(false);
  expect(looks().map((q) => q.count)).toEqual([1]);
});

// Round 1, C-1: the cases of the LS seat, as they are.
const DROPPED = /The connection dropped/;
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
});

describe('round 1: each sentence is true, and each door has a way back', () => {
  const slowly = () => { // a look that waits until it is told to answer
    let go: () => Promise<void> = async () => undefined;
    const ask = look;
    look = (q) => new Promise((done, fail) => { go = async () => { await ask(q).then(done, fail); }; });
    return async () => { await act(async () => go()); await wait(); };
  };
  const pressState = (p: Awaited<ReturnType<typeof mount>>) => p.view.getByTestId('book-press').props.accessibilityState as { busy: boolean; disabled: boolean };
  const fill = (p: Awaited<ReturnType<typeof mount>>) => (StyleSheet.flatten(p.view.getByTestId('book-press').props.style) as { backgroundColor?: string }).backgroundColor;
  const TAKEN = { state: 'taken' as const, skipped: true, taken_by: { client_name: 'Ana Reyes', start_at: iso('18 9:00'), end_at: later('18 9:00') } };
  const cases: Record<string, () => void> = {
    'the time is taken': () => { states[iso('18 9:00')] = TAKEN; },
    'the look did not come back': () => { look = async () => { throw offline(); }; },
    'the client cannot be booked': () => { look = async () => { throw refused(403, 'COACH_NOT_BOOKABLE'); }; },
    'an older server': () => { look = async () => { throw refused(404); }; },
  };

  it.each([['client', 'book-client-ana'], ['kind', 'book-kind-form']])('3: while it is on its way no choice of the row %s takes a tap, not in the same moment either, and a reader hears so', async (row, id) => {
    book = never;
    const p = await mount({ clientId: 'jordan' });
    await p.press(`book-${row}`);
    const [button, other] = [p.view.getByTestId('book-press'), p.view.getByTestId(id)];
    await act(async () => { await fireEvent.press(button); await fireEvent.press(other); }); // before the page is drawn again
    await wait(500);
    expect([p.rows(), presses().map((b) => [b.client_id, b.session_type_id])]).toEqual([['Client, Jordan Fox', 'Session, Strength session, 60 min', MON], [['jordan', 'strength']]]);
    expect(p.view.getByTestId(id).props.accessibilityState).toMatchObject({ checked: false, disabled: true });
  });

  it('5: only a welcome call: nothing loads, so the row Time does not say so', async () => {
    kinds = [type('hello', 'Welcome call', { is_welcome: true, duration_minutes: 20 })];
    const p = await mount({ clientId: 'jordan' });
    expect([p.rows()[2], p.opened(), p.has('Loading'), pressState(p).busy]).toEqual(['Time, Pick a time', ['kind'], false, false]);
    await p.press('book-kind-hello');
    expect(p.button()).toBe('Book Fri, Jan 15, 9:00 AM');
    await cleanup();
    const timed = await mount({ clientId: 'jordan', startAt: iso('18 9:00') }); // a time is there, and still no type to ask with
    expect([timed.rows()[2].startsWith('Time, Mon, Jan 18, 9:00 AM'), timed.opened(), pressState(timed).busy]).toEqual([true, ['kind'], false]);
  });

  it('5, 6: the button turns while the first look runs, also under a row Time that stands open with a time chosen; a later look leaves it still', async () => {
    const answer = slowly();
    const p = await mount({ clientId: 'jordan' });
    expect([pressState(p), p.there('book-press-spinner'), p.has('Jordan will be told.')]).toEqual([{ busy: true, disabled: true }, true, false]);
    await p.press('book-time');
    expect([p.button(), pressState(p).busy]).toEqual([`(${BOOK})`, true]);
    await p.press('book-time');
    expect(pressState(p).busy).toBe(true);
    const [waiting, green] = [fill(p), (await answer(), fill(p))]; // it waits in its own green, as every waiting button of the app
    expect(waiting).toBe(green);
    expect([p.button(), pressState(p).busy, p.has('Jordan will be told.')]).toEqual([BOOK, false, true]);
    await p.press('book-client');
    await p.press('book-client-ana');
    expect([p.button(), pressState(p).busy, p.has('Ana will be told.')]).toEqual([`(${BOOK})`, false, false]);
    await answer();
    expect([p.button(), p.has('Ana will be told.')]).toEqual([BOOK, true]);
  });

  it('5: no client yet, or no time: there is nothing to look at, so the button does not turn', async () => {
    const p = await mount();
    expect([p.button(), pressState(p).busy, slots().length]).toEqual(['(Pick a client)', false, 1]);
    await cleanup();
    open = {};
    const none = await mount({ clientId: 'jordan' });
    await none.press('book-time'); // closed by the coach, with no time chosen
    expect([none.button(), none.opened(), pressState(none).busy]).toEqual(['(Pick a time)', [], false]);
  });

  it.each(Object.keys(cases))('6: %s: nobody will be told, so it does not say so, and its room stays', async (name) => {
    cases[name]();
    const p = await mount({ clientId: 'jordan' }, [375, 583, 1.3]);
    const foot = () => p.lay().find((q) => q.part.props.testID === 'coach-book-footer')!.height;
    const before = foot();
    expect([p.button(), pressState(p).busy, p.has('Jordan will be told.')]).toEqual([`(${BOOK})`, false, false]); // it has its answer, so it does not turn
    const kept = p.view.getByText('Jordan will be told.', { includeHiddenElements: true }).parent!.props;
    expect([css({ props: kept } as Part).opacity, kept.accessibilityElementsHidden, kept.importantForAccessibility]).toEqual([0, true, 'no-hide-descendants']); // neither seen nor read
    [states, look] = [{}, dates];
    await p.press('book-client');
    await p.press('book-client-ana');
    expect([p.button(), p.has('Ana will be told.'), foot()]).toEqual([BOOK, true, before]);
  });

  const WHAT = ['taken', 'outside the hours', 'not checked'] as const;
  it.each([[375, 583, 1.3], [320, 490, 1], [320, 490, 1.3], [390, 699, 2]].flatMap(([width, height, scale]) => WHAT.map((what) => [width, height, scale, what] as const)))(
    '7: %i by %i between clock and tabs, text at %d, %s: the sentence under the row Time comes into sight by itself', async (width, height, scale, what) => {
      if (what === 'not checked') look = async () => { throw offline(); };
      else states[iso('18 9:00')] = what === 'taken' ? TAKEN : { state: 'outside_hours' };
      const answer = slowly();
      const p = await mount({ clientId: 'jordan' }, [width, height, scale]);
      const at = (...ids: string[]) => p.lay().find((q) => ids.includes(String(q.part.props.testID)))!;
      const SAID = ['book-line', 'book-look-error'];
      const place = (...ids: string[]) => ({ measureLayout: (_to: unknown, say: (...n: number[]) => void) => { const q = at(...ids); say(q.x, q.y - at('coach-book-scroll').y, q.width, q.height); } });
      let y = 0;
      const page = { getInnerViewRef: () => 'inner', get scrollTop() { return y; }, get clientHeight() { return at('coach-book-scroll').height; }, scrollTo: (to: { y: number }) => { y = to.y; } };
      const [proto, before] = [View.prototype as unknown as Record<string, unknown>, { parentElement: undefined, previousElementSibling: undefined, measureLayout: View.prototype.measureLayout }];
      Object.assign(proto, { parentElement: page, previousElementSibling: place('book-time'), ...place(...SAID) });
      try { await answer(); } finally { Object.assign(proto, before); }
      const [area, said] = [at('coach-book-scroll'), at(...SAID)];
      const top = said.y - area.y - y;
      expect([p.line() ?? 'not checked', top >= 0, top + said.height <= area.height]).toEqual([{ taken: 'Ana has 9:00 AM.', 'outside the hours': 'Outside your hours.', 'not checked': 'not checked' }[what], true, true]);
    });

  it('7: it is brought once for each time it is said, never under a row the coach has open, and nothing moves when there is nothing to say', async () => {
    const bring = jest.spyOn(picker, 'bringInSight').mockImplementation(() => undefined);
    const p = await mount({ clientId: 'jordan' });
    expect([p.button(), bring.mock.calls.length]).toEqual([BOOK, 0]);
    states[iso('18 10:00')] = states[iso('19 9:00')] = { state: 'outside_hours' };
    const answer = slowly();
    await p.press('book-time');
    await p.time(18, '10:00');
    await p.press('book-client'); // the coach looks at the clients while the answer is on its way
    await answer();
    expect([p.line(), p.opened(), bring.mock.calls.length]).toEqual(['Outside your hours.', ['client'], 0]);
    await p.press('book-client');
    expect(bring).toHaveBeenCalledTimes(1);
    look = dates;
    const next = slowly();
    await p.press('book-time');
    await p.time(19, '9:00');
    expect([p.line(), p.pale(), bring.mock.calls.length]).toEqual(['Outside your hours.', true, 1]); // still that of the time before
    await next();
    expect([p.line(), p.pale(), bring.mock.calls.length]).toEqual(['Outside your hours.', false, 2]); // the same words of another time
  });
});

describe('on the phone', () => {
  const end = (q: Placed) => q.y + q.height;
  const id = (all: Placed[], testID: string) => all.find((q) => q.part.props.testID === testID)!;
  const SIZES = [320, 375, 390].flatMap((width) => [1, 1.3, 2].map((scale) => [width, scale] as const));

  it.each(SIZES)('%i wide, text at %d: every word is whole and inside, every button is 44 or more, in each state', async (width, scale) => {
    clients = [person('jordan', 'Jordan Fox'), person('long', `${'Maximilian'.repeat(2)} ${'Konstantin'.repeat(2)}`)];
    states[iso('18 9:00')] = { state: 'outside_hours' };
    let ok = false;
    book = async (b) => { if (ok) return booked(b); throw refused(409, 'SLOT_TAKEN'); };
    const p = await mount({ clientId: 'jordan' }, [width, 667, scale]);
    const check = () => {
      const all = p.lay();
      const days = id(all, 'time-days'); // that row slides sideways
      for (const text of all.filter((q) => q.part.type === 'Text' && drawn(q.part) && !(days && q.y >= days.y && end(q) <= end(days)))) {
        const [whole] = onPhone([{ ...text.part, props: { ...text.part.props, numberOfLines: undefined } }], { width: Math.ceil(text.width), height: 700, fontScale: scale }).filter((q) => q.part.type === 'Text');
        expect([drawn(text.part), whole.height <= text.height + 0.5, text.x >= 0, text.x + text.width <= width + 0.5]).toEqual([drawn(text.part), true, true, true]);
        if (drawn(text.part).includes('\u00B7')) expect([drawn(text.part), /\n[^]*\u00B7|\u00B7[^]*\n/.test(drawn(text.part))]).toEqual([drawn(text.part), false]);
      }
      for (const b of all.filter((q) => ['button', 'radio'].includes(String(q.part.props.accessibilityRole)))) expect([b.part.props.accessibilityLabel, b.height >= 43.99, b.x + b.width <= width]).toEqual([b.part.props.accessibilityLabel, true, true]);
      expect(css(id(all, 'coach-book-footer')?.part).flexShrink ?? 0).toBe(0);
    };
    check();
    await p.press('book-client');
    check();
    await p.press('book-client-long');
    check();
    await p.press('book-press');
    check();
    await p.wheels('20 10:00');
    check();
    ok = true;
    await p.press('book-press');
    check();
  });

  it.each([[375, 1], [375, 1.3], [390, 1], [320, 1.3]])('6: at %i wide, text at %d, the answer to a press stands in sight over the button, which never moves or changes its height under a finger', async (width, scale) => {
    // Between the clock and the tabs: 667 less 20 and 64, or 844 less 47 and 98.
    const room = width === 390 ? 699 : 583;
    let answer: () => void = () => undefined;
    const p = await mount({ clientId: 'jordan' }, [width, room, scale]);
    const place = () => { const b = id(p.lay(), 'book-press'); return [b.y, b.height].map(Math.round); };
    const first = place();
    expect(first[0] + first[1]).toBeLessThanOrEqual(room);
    await p.press('book-client', 0);
    expect(place()).toEqual(first);
    await p.press('book-client-ana', 0);
    expect([p.button(), place()]).toEqual([`(${BOOK})`, first]);
    await wait(400);
    expect([p.button(), place()]).toEqual([BOOK, first]);
    const foot = p.view.getByTestId('book-press').parent!;
    await fireEvent(foot, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: width - 48, height: first[1] } } });
    book = () => new Promise((_done, fail) => { answer = () => fail(offline()); });
    await p.press('book-press');
    expect(place()).toEqual(first);
    await act(async () => answer());
    await wait();
    const said = id(p.lay(), 'book-said');
    expect([place(), said.y >= 0, end(said) <= first[0] + 0.5]).toEqual([first, true, true]);
  });

  it.each([[375, 667, 260, 1], [375, 667, 260, 1.3], [390, 844, 336, 1]])('4: %i by %i with a keyboard of %i, text at %d: the search and the client it finds stand over the keyboard, and a tap takes that client', async (width, height, keys, scale) => {
    clients = Array.from({ length: 45 }, (_, i) => person(`c${i}`, `Client ${i}`));
    const p = await mount(undefined, [width, height, scale]);
    const place = (what: (q: Placed) => boolean) => p.lay().find(what)!;
    const area = () => place((q) => q.part.props.testID === 'coach-book-scroll');
    let y = 0;
    // As far as an iPhone goes: it makes room under the page for what the keyboard covers of it.
    const long = () => { const all = p.lay(); const i = all.findIndex((q) => q.part.props.testID === 'coach-book-scroll'); return Math.max(0, all[i + 1].height + Math.max(0, end(all[i]) - (height - keys)) - all[i].height); };
    jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((to: { y: number }) => { y = Math.min(to.y, long()); }) as never);
    jest.spyOn(TextInput.prototype as unknown as { measureLayout: (within: unknown, done: (...at: number[]) => void) => void }, 'measureLayout')
      .mockImplementation((_within, done) => { const box = place((q) => q.part.props.testID === 'book-search'); done(box.x, box.y - area().y, box.width, box.height); });
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
    await fireEvent(p.view.getByTestId('book-search'), 'focus');
    await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenX: 0, screenY: height - keys, width, height: keys }, duration: 0, easing: 'keyboard' }); });
    const top = place((q) => q.part.props.testID === 'book-search').y;
    expect([top - y >= 0, top - y <= 24]).toEqual([true, true]); // up to the page's edge, for the most names under it
    await fireEvent.changeText(p.view.getByTestId('book-search'), 'client 44');
    y = Math.min(y, long());
    const [search, found] = ['book-search', 'book-client-c44'].map((testID) => place((q) => q.part.props.testID === testID));
    expect([search.y - y >= 0, end(found) - y <= height - keys]).toEqual([true, true]);
    // The page has another height: the search is brought up once more. A coach who has scrolled on is not brought back.
    const goes = (ScrollView.prototype.scrollTo as jest.Mock).mock.calls.length + 1;
    await fireEvent(p.view.getByTestId('coach-book-scroll'), 'contentSizeChange', width, 950);
    expect(ScrollView.prototype.scrollTo).toHaveBeenCalledTimes(goes);
    await fireEvent.scroll(p.view.getByTestId('coach-book-scroll'), { nativeEvent: { contentOffset: { x: 0, y: top + 200 } } });
    await fireEvent(p.view.getByTestId('coach-book-scroll'), 'contentSizeChange', width, 900);
    expect(ScrollView.prototype.scrollTo).toHaveBeenCalledTimes(goes);
    await p.press('book-client-c44');
    expect(p.rows()[0]).toBe('Client, Client 44');
  });

  it('4: a row that a tap opens is brought into sight with what it opens, until it is touched; a row that stands open from the start moves nothing', async () => {
    const bring = jest.spyOn(picker, 'bringInSight').mockImplementation(() => undefined);
    const p = await mount(undefined, [375, 583, 1]);
    const laid = (row: string) => fireEvent(p.view.getByTestId(`book-${row}-open`), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 1, height: 1 } } });
    await laid('client');
    expect(bring).not.toHaveBeenCalled();
    await p.press('book-client-jordan');
    await p.press('book-time');
    await laid('time');
    expect(bring).toHaveBeenCalledTimes(1);
    await fireEvent(p.view.getByTestId('book-time-open'), 'touchStart');
    await laid('time');
    expect(bring).toHaveBeenCalledTimes(1);
  });
});
