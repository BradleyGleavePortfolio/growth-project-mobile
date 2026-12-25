/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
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

/** The phone stands in New York. The server's open times, as whole moments. */
const serve = (now: string, starts: string[]) => {
  jest.setSystemTime(new Date(now));
  const server = get.getMockImplementation()!;
  get.mockImplementation((path: string, o: { params: Record<string, string> }) => (String(path).includes('open-slots')
    ? Promise.resolve({ data: { timezone: 'America/New_York', slots: starts.map((start_at) => ({ start_at, end_at: start_at })).filter((s) => s.start_at >= o.params.from && s.start_at < o.params.to) } })
    : server(path, o as never)));
};
const sent = () => presses().map((b) => b.starts);
const NY = (utc: string) => new Date(utc).toLocaleString('en-US', { timeZone: 'America/New_York' });
it('Z0: the phone stands in New York', () => { expect(NY('2027-01-18T14:00:00Z')).toBe(new Date('2027-01-18T14:00:00Z').toLocaleString('en-US')); });

it.each<[string, string | null, string]>([
  ['Los Angeles', 'America/Los_Angeles', ', 6:00 AM for Jordan'], ['Phoenix', 'America/Phoenix', ', 7:00 AM for Jordan'], ['no zone', null, ''], ['a zone the phone does not know', 'Mars/Olympus', ''], ['the same clock', 'America/Detroit', ''],
])('Z1: a client in %s', async (_name, theirs, more) => {
  zone = theirs;
  serve('2027-01-13T14:41:00Z', ['2027-01-18T14:00:00.000Z']);
  const p = await mount({ clientId: 'jordan' });
  expect([p.rows()[2], p.button()]).toEqual([`Time, Mon, Jan 18, 9:00 AM${more}`, 'Book Mon, Jan 18, 9:00 AM']);
  await p.press('book-press');
  expect(sent()).toEqual([['2027-01-18T14:00:00.000Z']]);
});

it('Z2: the day of the client is another one', async () => {
  zone = 'America/Los_Angeles';
  serve('2027-01-13T14:41:00Z', []);
  const p = await mount({ clientId: 'jordan', startAt: '2027-01-18T05:30:00.000Z' });
  expect(p.rows()[2]).toBe('Time, Mon, Jan 18, 12:30 AM, Sun 9:30 PM for Jordan');
  await p.press('book-press');
  expect(sent()).toEqual([['2027-01-18T05:30:00.000Z']]);
});

it.each([
  ['Phoenix, the Friday before Mar 14', 'America/Phoenix', '2027-03-12T14:00:00.000Z', 'Fri, Mar 12, 9:00 AM', '7:00 AM'],
  ['Phoenix, the Monday after', 'America/Phoenix', '2027-03-15T13:00:00.000Z', 'Mon, Mar 15, 9:00 AM', '6:00 AM'],
  ['Los Angeles, the Monday after', 'America/Los_Angeles', '2027-03-15T13:00:00.000Z', 'Mon, Mar 15, 9:00 AM', '6:00 AM'],
  ['Los Angeles, on Mar 14 while only New York has changed', 'America/Los_Angeles', '2027-03-14T07:30:00.000Z', 'Sun, Mar 14, 3:30 AM', 'Sat 11:30 PM'],
])('Z3: %s', async (_name, theirs, start, mine, clock) => {
  zone = theirs;
  serve('2027-03-10T15:00:00Z', [start]);
  const p = await mount({ clientId: 'jordan' });
  expect([p.rows()[2], p.button()]).toEqual([`Time, ${mine}, ${clock} for Jordan`, `Book ${mine}`]);
  await p.press('book-press');
  expect([sent(), p.texts('booked-card')[0]]).toEqual([[[start]], mine]);
});

it.each([['the first 1:30', '2027-11-07T05:30:00.000Z', '1:30 AM EDT', 'Sat 10:30 PM PDT'], ['the second 1:30', '2027-11-07T06:30:00.000Z', '1:30 AM EST', 'Sat 11:30 PM']])('Z4: Nov 7, %s says which one it is, on the row, the button and the booked page', async (_name, start, mine) => {
  zone = 'America/Los_Angeles';
  states[start] = { state: 'outside_hours' };
  serve('2027-11-03T15:00:00Z', [start]);
  const p = await mount({ clientId: 'jordan' });
  process.stdout.write(`Z4 ${p.rows()[2]}\n`);
  expect([p.button(), p.rows()[2].startsWith(`Time, Sun, Nov 7, ${mine}, `)]).toEqual([`Book Sun, Nov 7, ${mine}`, true]);
  await p.press('book-press');
  expect([sent(), p.texts('booked-card')[0]]).toEqual([[[start]], `Sun, Nov 7, ${mine}`]);
});

it('Z5: Nov 7, taken at the first 1:30: the line says which one', async () => {
  const start = '2027-11-07T05:30:00.000Z';
  states[start] = { state: 'taken', skipped: true, taken_by: { client_name: 'Ana Reyes', start_at: start, end_at: start } };
  serve('2027-11-03T15:00:00Z', [start]);
  const p = await mount({ clientId: 'jordan' });
  expect([p.line(), p.button()]).toEqual(['Ana has 1:30 AM EDT.', '(Book Sun, Nov 7, 1:30 AM EDT)']);
});

it.each([['2027-03-14', '2027-03-10T15:00:00Z', '2027-03-14T05:00:00.000Z'], ['2027-03-15', '2027-03-10T15:00:00Z', '2027-03-15T04:00:00.000Z'], ['2027-11-07', '2027-11-03T15:00:00Z', '2027-11-07T04:00:00.000Z'], ['2027-11-08', '2027-11-03T15:00:00Z', '2027-11-08T05:00:00.000Z']])(
  'Z6: a day alone, %s, begins at its own midnight', async (day, now, midnight) => {
    serve(now, []);
    await mount({ clientId: 'jordan', startAt: day });
    expect(slots()[0].from).toBe(midnight);
  });

it('Z7: from tomorrow on, on the Saturday before the clocks change: no hour of tomorrow is lost', async () => {
  serve('2027-03-13T23:00:00Z', ['2027-03-14T05:00:00.000Z', '2027-03-14T13:00:00.000Z']);
  const p = await mount({ clientId: 'jordan' });
  expect([slots()[0].from, p.button()]).toEqual(['2027-03-14T05:00:00.000Z', 'Book Sun, Mar 14, 12:00 AM']);
});

it('Z8: the hour that Mar 14 skips, picked on the wheels: the button says the time that is booked', async () => {
  serve('2027-03-10T15:00:00Z', []);
  const p = await mount({ clientId: 'jordan' });
  await p.press('time-other');
  await act(async () => p.view.getByTestId('time-wheels').props.onValueChange({}, new Date(2027, 2, 14, 12, 0)));
  await p.press('time-wheels-done');
  await act(async () => p.view.getByTestId('time-wheels').props.onValueChange({}, new Date(2027, 2, 14, 2, 30)));
  await p.press('time-wheels-done');
  const words = p.button();
  await p.press('book-press');
  process.stdout.write(`Z8 ${words} ${JSON.stringify(sent())} ${NY(sent()[0][0])}\n`);
  expect(words).toBe('Book Sun, Mar 14, 3:30 AM');
  expect(sent()).toEqual([['2027-03-14T07:30:00.000Z']]);
});

it('Z9: a page that is opened just before midnight and pressed after it: the day on the button is the day that is sent', async () => {
  serve('2027-01-14T04:58:00Z', ['2027-01-14T14:00:00.000Z']);
  const p = await mount({ clientId: 'jordan' });
  expect(p.button()).toBe('Book Thu, Jan 14, 9:00 AM');
  await wait(300_000);
  await p.press('book-press');
  expect(sent()).toEqual([['2027-01-14T14:00:00.000Z']]);
});
